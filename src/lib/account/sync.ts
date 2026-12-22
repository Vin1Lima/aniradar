// Sincronização entre a cópia local (localStorage) e a conta no Supabase.
// Projeto: docs/superpowers/specs/2026-12-21-contas-design.md

import { loadAddons } from '../addons'
import { getDefaultFeed, loadFeeds } from '../feeds'
import {
  cleanDefaults,
  clearKinds,
  hasLocalData,
  kindOfKey,
  mergeFields,
  mergeKind,
  mergesByItem,
  readKind,
  sameItems,
  SYNC_KEYS,
  SYNC_KINDS,
  writeKind,
  type SyncKind,
} from './data'
import type { Remote, RemoteRow } from './remote'
import { isApplyingRemote, onWrite } from './writes'

export const STATE_KEY = 'vistream:sync:v1'
/** dados de antes das contas, que ainda não foram levados para nenhuma conta */
export const LEGACY_KEY = 'vistream:legacy:v1'
/** conta dona da cópia local */
export const OWNER_KEY = 'vistream:owner:v1'

/** espera depois da última mudança antes de enviar */
export const SEND_DELAY_MS = 2000
/** a posição do vídeo muda a cada 5 s: envia com menos frequência */
export const RESUME_DELAY_MS = 15_000

export interface SyncStatus {
  /** tipos ainda não enviados */
  pending: number
  offline: boolean
  /** tipos que a conta não aceitou (banco mais antigo que o app, ou dados demais) */
  rejected: SyncKind[]
  /** há dados de antes das contas neste computador */
  legacy: boolean
}

interface State {
  userId: string
  pending: Partial<Record<SyncKind, string>>
  seen: Partial<Record<SyncKind, string>>
  /** a cópia local já foi igualada à conta pelo menos uma vez */
  synced: boolean
  /** as preferências na última vez em que eram iguais às da conta */
  prefs?: unknown
}

/** quantas vezes juntar de novo quando outro aparelho grava bem na hora do envio */
const MERGE_TRIES = 3

const DEFAULT_KINDS: SyncKind[] = ['addons', 'feeds', 'feed_default']
const time = (iso: string | undefined) => (iso ? Date.parse(iso) : -Infinity)

/** Erro do Postgres por regra da tabela (ex.: 23514, check): repetir não adianta até o banco mudar. */
function isRejection(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code
  return typeof code === 'string' && /^(23|22|42)/.test(code)
}

export function createSync(opts: { remote: Remote; userId: string; storage?: Storage; now?: () => number }) {
  const { remote, userId } = opts
  const storage = opts.storage ?? localStorage
  const now = opts.now ?? Date.now
  const timers = new Map<SyncKind, ReturnType<typeof setTimeout>>()
  const statusListeners = new Set<(s: SyncStatus) => void>()
  const cleanups: (() => void)[] = []
  let offline = false
  let owner = false
  let stopped = false
  let chain: Promise<unknown> = Promise.resolve()

  function loadState(): State {
    try {
      const s = JSON.parse(storage.getItem(STATE_KEY) ?? 'null') as State | null
      if (s && s.userId === userId && s.pending && s.seen) return { ...s, synced: s.synced === true }
    } catch {
      // estado quebrado: começa de novo
    }
    return { userId, pending: {}, seen: {}, synced: false }
  }
  let state = loadState()
  const saveState = () => {
    try {
      storage.setItem(STATE_KEY, JSON.stringify(state))
    } catch {
      // armazenamento cheio: as pendências ficam só nesta visita
    }
  }

  /** Tipos que o banco recusou no último envio. */
  const rejected = new Set<SyncKind>()
  /** O que falta mandar e o banco aceita: um tipo recusado não vira pendência. */
  const waiting = () => (Object.keys(state.pending) as SyncKind[]).filter((k) => !rejected.has(k)).length

  const status = (): SyncStatus => ({
    pending: waiting(),
    offline,
    rejected: [...rejected],
    // só depois de baixar a conta: juntar antes disso apagaria o que ela tem
    legacy: state.synced && storage.getItem(LEGACY_KEY) != null,
  })
  const emit = () => {
    const s = status()
    statusListeners.forEach((l) => l(s))
  }

  /** Uma coisa de cada vez: envios e downloads não se cruzam. */
  function queue<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn, fn)
    chain = run.catch(() => undefined)
    return run
  }

  function markPending(kind: SyncKind) {
    state.pending[kind] = new Date(now()).toISOString()
    saveState()
    emit()
    // a posição do vídeo é gravada a cada 5 s enquanto toca: envia a cada 15 s, sem adiar
    if (kind === 'resume' && timers.has(kind)) return
    schedule(kind)
  }

  function schedule(kind: SyncKind) {
    clearTimeout(timers.get(kind))
    timers.set(
      kind,
      setTimeout(() => {
        timers.delete(kind)
        void flush()
      }, kind === 'resume' ? RESUME_DELAY_MS : SEND_DELAY_MS),
    )
  }

  async function publishDefaults() {
    // só com a cópia local já igual à conta: senão publicaria um padrão vazio
    if (!state.synced || stopped) return
    const d = cleanDefaults(loadAddons(storage), loadFeeds(storage), getDefaultFeed(storage))
    await remote.putDefaults(d).catch(() => undefined)
  }

  async function pullNow(force: SyncKind[] = []) {
    const rows = await remote.fetchAll()
    if (stopped) return
    for (const row of rows) {
      if (!SYNC_KINDS.includes(row.kind)) continue
      const forced = force.includes(row.kind)
      if (row.kind === 'prefs' && (forced || !state.pending.prefs || !state.synced)) state.prefs = row.data
      if (state.pending[row.kind] && !forced) {
        // editado aqui antes do primeiro download da conta: junta, para não apagar o da conta
        if (!state.synced) writeKind(storage, row.kind, mergeKind(row.kind, readKind(storage, row.kind), row.data))
        continue
      }
      if (!forced && time(row.updated_at) <= time(state.seen[row.kind])) continue
      writeKind(storage, row.kind, row.data)
      state.seen[row.kind] = row.updated_at
    }
    state.synced = true
    saveState()
  }

  function pull(): Promise<void> {
    return queue(async () => {
      if (stopped) return
      try {
        await pullNow()
        offline = false
      } catch {
        offline = true
      }
      emit()
    })
  }

  /**
   * Lista, posições, assistidos e preferências: junta com o que está na conta, item por item, e envia.
   * Assim dois aparelhos que mudaram coisas diferentes ficam com as duas mudanças.
   */
  async function sendMerged(kind: SyncKind) {
    for (let i = 0; i < MERGE_TRIES && !stopped; i++) {
      const editedAt = state.pending[kind]
      if (!editedAt) return
      const row = (await remote.fetchAll([kind])).find((r: RemoteRow) => r.kind === kind)
      if (stopped) return
      const local = readKind(storage, kind)
      const merged = !row ? local : kind === 'prefs' ? mergeFields(state.prefs, local, row.data) : mergeKind(kind, local, row.data)
      if (row && !sameItems(merged, local)) writeKind(storage, kind, merged)
      let done = merged === undefined || (!!row && sameItems(merged, row.data))
      if (!done) {
        // só um instante depois da linha que foi juntada: se outro aparelho gravou nesse meio tempo, o
        // servidor recusa e a junção recomeça com o que ele mandou (a hora daqui passaria por cima)
        const at = row ? new Date(time(row.updated_at) + 1).toISOString() : editedAt
        done = await remote.put(kind, merged, at)
      }
      if (!done) continue
      if (kind === 'prefs') state.prefs = merged
      if (state.pending[kind] === editedAt) delete state.pending[kind]
      // o servidor guarda a hora dele (limita relógio adiantado): o próximo download a registra
      delete state.seen[kind]
      saveState()
      return
    }
  }

  function flush(): Promise<boolean> {
    return queue(async () => {
      timers.forEach((t) => clearTimeout(t))
      timers.clear()
      if (stopped) return waiting() === 0
      let defaultsChanged = false
      rejected.clear()
      try {
        // nunca envia sem ter baixado a conta antes: o envio substitui o tipo inteiro
        if (!state.synced) await pullNow()
        for (const kind of SYNC_KINDS) {
          const editedAt = state.pending[kind]
          if (!editedAt || stopped) continue
          if (mergesByItem(kind) || kind === 'prefs') {
            try {
              await sendMerged(kind)
            } catch (err) {
              if (!isRejection(err)) throw err
              rejected.add(kind)
            }
            continue
          }
          const local = readKind(storage, kind)
          const data = local ?? (kind === 'feed_default' ? '' : undefined)
          let ok: boolean
          try {
            ok = data === undefined ? true : await remote.put(kind, data, editedAt)
          } catch (err) {
            // o banco não aceita este tipo ainda: não é falta de internet, e os outros seguem
            if (!isRejection(err)) throw err
            rejected.add(kind)
            continue
          }
          const editedAgain = state.pending[kind] !== editedAt
          if (!editedAgain) delete state.pending[kind]
          if (ok) {
            // o servidor guarda a hora dele (limita relógio adiantado): o próximo download a registra
            delete state.seen[kind]
            if (DEFAULT_KINDS.includes(kind)) defaultsChanged = true
          } else if (!editedAgain) {
            // o servidor tem uma edição mais nova (outro computador): fica a dele
            await pullNow([kind])
          }
          saveState()
        }
        offline = false
      } catch {
        offline = true
      }
      if (defaultsChanged && owner) await publishDefaults()
      // outro aparelho gravou na frente em todas as tentativas: tenta de novo daqui a pouco
      if (!offline && !stopped) {
        for (const kind of SYNC_KINDS) {
          if (state.pending[kind] && !rejected.has(kind) && !timers.has(kind)) schedule(kind)
        }
      }
      emit()
      return waiting() === 0
    })
  }

  /** Guarda à parte os dados de antes das contas, para quem entrar decidir. */
  function setAsideLegacy() {
    if (!hasLocalData(storage)) return
    let legacy: Partial<Record<SyncKind, unknown>> = {}
    try {
      legacy = JSON.parse(storage.getItem(LEGACY_KEY) ?? '{}') as typeof legacy
    } catch {
      legacy = {}
    }
    for (const kind of SYNC_KINDS) {
      const local = readKind(storage, kind)
      if (local !== undefined) legacy[kind] = mergeKind(kind, local, legacy[kind])
    }
    storage.setItem(LEGACY_KEY, JSON.stringify(legacy))
  }

  function listen() {
    cleanups.push(
      onWrite((key) => {
        const kind = kindOfKey(key)
        if (kind) markPending(kind)
      }),
    )
    if (typeof window === 'undefined') return
    // a janela do player grava a posição do vídeo e a aparência da legenda; outras abas do site só repetiriam o que já veio
    const onStorage = (e: StorageEvent) => {
      if (e.newValue == null || isApplyingRemote()) return
      if (e.key === SYNC_KEYS.resume) markPending('resume')
      if (e.key === SYNC_KEYS.prefs) markPending('prefs')
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    // volta do player (ou de outro programa): manda o que ficou e baixa o que mudou fora
    const onFocus = () => {
      void flush()
      void pull()
    }
    const onOnline = onFocus
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onOnline)
    window.addEventListener('pagehide', onHide)
    cleanups.push(() => {
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('pagehide', onHide)
    })
  }

  async function start() {
    const previous = storage.getItem(OWNER_KEY)
    if (previous == null) setAsideLegacy()
    if (previous !== userId) {
      // cópia local de antes das contas (já guardada à parte) ou de outra conta: não serve aqui
      clearKinds(storage)
      state = { userId, pending: {}, seen: {}, synced: false }
      saveState()
    }
    storage.setItem(OWNER_KEY, userId)
    listen()
    owner = await remote.isOwner().catch(() => false)
    if (stopped) return
    await pull()
    if (stopped) return
    if (Object.keys(state.pending).length) await flush()
    else emit()
    // dono: o padrão acompanha os add-ons e feeds dele desde o primeiro login como dono
    if (owner) await publishDefaults()
  }

  /**
   * "Levar para esta conta": baixa a conta de novo e junta os dados de antes das contas a ela.
   * false: sem internet, nada mudou (a pergunta continua).
   */
  function adoptLegacy(): Promise<boolean> {
    return queue(async () => {
      if (stopped) return false
      try {
        await pullNow()
      } catch {
        offline = true
        emit()
        return false
      }
      let legacy: Partial<Record<SyncKind, unknown>>
      try {
        legacy = JSON.parse(storage.getItem(LEGACY_KEY) ?? '{}') as typeof legacy
      } catch {
        legacy = {}
      }
      for (const kind of SYNC_KINDS) {
        if (legacy[kind] === undefined) continue
        writeKind(storage, kind, mergeKind(kind, legacy[kind], readKind(storage, kind)))
        markPending(kind)
      }
      storage.removeItem(LEGACY_KEY)
      emit()
      return true
    })
  }

  function stop() {
    stopped = true
    timers.forEach((t) => clearTimeout(t))
    timers.clear()
    cleanups.splice(0).forEach((c) => c())
  }

  /**
   * Envia o que falta e apaga a cópia local. false: não deu para enviar tudo, nada foi apagado.
   * `force` sai mesmo assim, perdendo o que não foi enviado.
   */
  async function signOut(force = false): Promise<boolean> {
    const done = await flush()
    if ((!done || rejected.size > 0) && !force) return false
    stop()
    clearKinds(storage)
    storage.removeItem(STATE_KEY)
    storage.removeItem(OWNER_KEY)
    return true
  }

  return {
    start,
    pull,
    flush,
    adoptLegacy,
    stop,
    signOut,
    status,
    isOwner: () => owner,
    onStatus(l: (s: SyncStatus) => void) {
      statusListeners.add(l)
      return () => {
        statusListeners.delete(l)
      }
    },
  }
}

export type Sync = ReturnType<typeof createSync>

// O que cada conta guarda, como juntar duas versões e o que do dono pode ir como padrão.

import { ADDONS_KEY, isErai, type Addon } from '../addons'
import { DEFAULT_FEED_KEY, FEEDS_KEY, type SavedFeed } from '../feeds'
import { isRemoved, STORAGE_KEY as LIST_KEY } from '../list'
import { PREFS_KEY } from '../prefs'
import { MAX_ENTRIES as RESUME_MAX, RESUME_KEY } from '../resume'
import { MAX_ENTRIES as WATCHED_MAX, WATCHED_KEY } from '../watched'
import { applyingRemote } from './writes'

export type SyncKind = 'list' | 'resume' | 'addons' | 'feeds' | 'feed_default' | 'prefs' | 'watched'
export const SYNC_KINDS: SyncKind[] = ['list', 'resume', 'addons', 'feeds', 'feed_default', 'prefs', 'watched']

export const SYNC_KEYS: Record<SyncKind, string> = {
  list: LIST_KEY,
  resume: RESUME_KEY,
  addons: ADDONS_KEY,
  feeds: FEEDS_KEY,
  feed_default: DEFAULT_FEED_KEY,
  prefs: PREFS_KEY,
  watched: WATCHED_KEY,
}

export function kindOfKey(key: string | null): SyncKind | null {
  return SYNC_KINDS.find((k) => SYNC_KEYS[k] === key) ?? null
}

/** O valor guardado; undefined se não há nada ou o JSON está quebrado. */
export function readKind(storage: Storage, kind: SyncKind): unknown {
  let raw: string | null
  try {
    raw = storage.getItem(SYNC_KEYS[kind])
  } catch {
    return undefined
  }
  if (raw == null) return undefined
  if (kind === 'feed_default') return raw
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

/** Grava o que veio da conta, sem contar como edição local, e avisa as telas abertas. */
export function writeKind(storage: Storage, kind: SyncKind, data: unknown): void {
  const key = SYNC_KEYS[kind]
  applyingRemote(() => {
    try {
      if (data == null || data === '') storage.removeItem(key)
      else storage.setItem(key, kind === 'feed_default' ? String(data) : JSON.stringify(data))
    } catch {
      // armazenamento cheio ou bloqueado: a conta continua certa no servidor
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new StorageEvent('storage', { key }))
  })
}

export function clearKinds(storage: Storage): void {
  for (const kind of SYNC_KINDS) writeKind(storage, kind, null)
}

const isEmpty = (v: unknown) =>
  v == null || v === '' || (Array.isArray(v) ? v.length === 0 : typeof v === 'object' && Object.keys(v).length === 0)

type Stamped = Record<string, unknown>
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Só marcas de itens tirados (lista) ou de vídeos terminados (posições) não são dados. */
const isOnlyMarks = (kind: SyncKind, v: unknown) =>
  isRecord(v) &&
  ((kind === 'list' && Object.values(v).every(isRemoved)) ||
    (kind === 'resume' && Object.values(v).every((p) => isRecord(p) && p.time === 0)))

export function hasLocalData(storage: Storage): boolean {
  return SYNC_KINDS.some((k) => {
    const v = readKind(storage, k)
    return !isEmpty(v) && !isOnlyMarks(k, v)
  })
}

/** Tipos em que cada item tem a sua hora: dá para juntar dois aparelhos sem perder nada. */
export const mergesByItem = (kind: SyncKind) => kind === 'list' || kind === 'resume' || kind === 'watched'

/** Os mesmos itens, em qualquer ordem. */
export function sameItems(a: unknown, b: unknown): boolean {
  if (!isRecord(a) || !isRecord(b)) return JSON.stringify(a) === JSON.stringify(b)
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameItems(a[k], b[k]))
}

/** Os `max` itens mais recentes (o limite que cada tipo guarda). */
function newest(all: Stamped, max: number): Stamped {
  const entries = Object.entries(all)
  if (entries.length <= max) return all
  const at = (v: unknown) => (isRecord(v) && typeof v.at === 'number' ? v.at : 0)
  return Object.fromEntries(entries.sort(([, a], [, b]) => at(b) - at(a)).slice(0, max))
}

/** Por chave, fica a versão com o carimbo de hora maior. */
function newestPerKey(a: unknown, b: unknown, stamp: string): Stamped {
  const out: Stamped = { ...(isRecord(b) ? b : {}) }
  if (!isRecord(a)) return out
  for (const [key, value] of Object.entries(a)) {
    const other = out[key]
    const t = (v: unknown) => (isRecord(v) && typeof v[stamp] === 'number' ? v[stamp] : -Infinity)
    if (other === undefined || t(value) > t(other)) out[key] = value
  }
  return out
}

function unionBy<T>(a: unknown, b: unknown, key: (x: T) => string): T[] {
  const out: T[] = Array.isArray(b) ? [...(b as T[])] : []
  const seen = new Set(out.map(key))
  for (const item of Array.isArray(a) ? (a as T[]) : []) {
    if (!seen.has(key(item))) {
      seen.add(key(item))
      out.push(item)
    }
  }
  return out
}

/** Junta os dados deste computador (`local`) com os da conta, sem perder nenhum dos dois. */
export function mergeKind(kind: SyncKind, local: unknown, account: unknown): unknown {
  switch (kind) {
    case 'list':
      return newestPerKey(local, account, 'updatedAt')
    case 'resume':
      return newest(newestPerKey(local, account, 'at'), RESUME_MAX)
    case 'watched':
      return newest(newestPerKey(local, account, 'at'), WATCHED_MAX)
    case 'addons':
      return unionBy<Addon>(local, account, (a) => a.manifestUrl)
    case 'feeds':
      return unionBy<SavedFeed>(local, account, (f) => f.url)
    case 'feed_default':
    case 'prefs':
      return isEmpty(account) ? (local ?? null) : account
  }
}

/**
 * As preferências são independentes: o que mudou aqui desde a última vez igual à conta (`base`) entra no
 * que a conta tem agora, sem apagar o que outro aparelho escolheu.
 */
export function mergeFields(base: unknown, local: unknown, account: unknown): unknown {
  const was = isRecord(base) ? base : {}
  const here = isRecord(local) ? local : {}
  const out: Record<string, unknown> = { ...(isRecord(account) ? account : {}) }
  for (const key of new Set([...Object.keys(was), ...Object.keys(here)])) {
    if (sameItems(was[key], here[key])) continue
    if (key in here) out[key] = here[key]
    else delete out[key]
  }
  return out
}

const PAID = ['realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'torbox', 'offcloud', 'easydebrid', 'putio']
const PAID_RE = new RegExp(PAID.join('|'), 'i')
const SECRET_WORD = /api_?key|token|passkey|password|secret/i
const FEED_PARAMS = ['token', 'passkey', 'key', 'apikey', 'auth', 'uid', 'rsskey', 'secret', 'pid']
/** trecho de caminho que parece configuração codificada (Comet, MediaFusion etc.) */
const ENCODED = /^[A-Za-z0-9+/_=%-]{41,}$/

/** Letras e números misturados, 16 ou mais seguidos: tem cara de chave, não de nome de página. */
const looksLikeKey = (text: string) =>
  text.split(/[^A-Za-z0-9]+/).some((t) => t.length >= 16 && /\d/.test(t) && /[A-Za-z]/.test(t))

/** O add-on sem chave de serviço pago; null se não dá para ter certeza de que está limpo. */
function cleanAddon(a: Addon): Addon | null {
  let url: URL
  try {
    url = new URL(a.manifestUrl)
  } catch {
    return null
  }
  const parts = url.pathname.split('/').filter(Boolean)
  if (url.username || url.password || parts.at(-1) !== 'manifest.json') return null
  const config = parts.slice(0, -1)
  if (url.hostname === 'torrentio.strem.fun' && config.length <= 1) {
    const options = (config[0] ? decodeURIComponent(config[0]) : '')
      .split('|')
      .filter((o) => o && !PAID_RE.test(o.split('=')[0]) && o.split('=')[0] !== 'debridoptions')
    const base = `${url.origin}${options.length ? `/${options.join('|')}` : ''}`
    return { ...a, manifestUrl: `${base}/manifest.json`, base }
  }
  if (url.search || config.some((p) => PAID_RE.test(p) || SECRET_WORD.test(p) || ENCODED.test(p) || looksLikeKey(p))) return null
  return a
}

function isPersonalFeed(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.username || u.password || looksLikeKey(u.pathname)) return true
    if ([...u.searchParams].some(([k, v]) => FEED_PARAMS.includes(k.toLowerCase()) || SECRET_WORD.test(k) || looksLikeKey(v))) return true
    return /\/(token|passkey|rsskey|apikey)[=/]/i.test(u.pathname)
  } catch {
    return true
  }
}

export interface Defaults {
  addons: Addon[]
  feeds: SavedFeed[]
  feed_default: string | null
}

/** O que dos add-ons e feeds do dono pode ir para contas de outras pessoas. */
export function cleanDefaults(addons: Addon[], feeds: SavedFeed[], feedDefault: string | null): Defaults {
  const cleanFeeds = feeds.filter((f) => !isPersonalFeed(f.url))
  const seen = new Set<string>()
  return {
    addons: addons
      .filter((a) => !a.builtIn && !isErai(a))
      .flatMap((a) => cleanAddon(a) ?? [])
      .filter((a) => !seen.has(a.manifestUrl) && !!seen.add(a.manifestUrl)),
    feeds: cleanFeeds,
    feed_default: feedDefault && !isPersonalFeed(feedDefault) ? feedDefault : null,
  }
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError, type Session, type SupabaseClient, type User } from '@supabase/supabase-js'
import { addAddon, loadAddons } from '../addons'
import { addFeed, getDefaultFeed, loadFeeds, setDefaultFeed } from '../feeds'
import { TERMS_VERSION } from '../legal'
import { clearKinds, readKind, SYNC_KINDS } from './data'
import { recoveryFromUrl, SITE_URL, supabase, type Recovery } from './client'
import { supabaseRemote } from './remote'
import { authStorage, remembers, setRemember } from './remember'
import { createSync, LEGACY_KEY, OWNER_KEY, STATE_KEY, type Sync, type SyncStatus } from './sync'

export interface Account {
  id: string
  email: string
  name: string
  /** versão dos Termos e da Política que a conta aceitou (null: nenhuma) */
  termsVersion: string | null
  createdAt: string | null
  /** aberta com a sessão guardada, sem falar com o servidor */
  offline: boolean
}

/** Troca de senha pelo link do e-mail. */
export interface RecoveryState {
  error: string | null
  /** de quem é a conta do link */
  email: string | null
}

/** O e-mail que está no token (só para mostrar; quem confere é o Supabase). */
function tokenEmail(token: string): string | null {
  try {
    const body = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { email } = JSON.parse(atob(body)) as { email?: unknown }
    return typeof email === 'string' ? email : null
  } catch {
    return null
  }
}

export interface AccountApi {
  /** há Supabase configurado: o app pede login */
  enabled: boolean
  loading: boolean
  account: Account | null
  sync: SyncStatus | null
  /** veio de um link de troca de senha: a página de senha nova manda */
  recovery: RecoveryState | null
  /** remember: "Manter conectado" (abre já logado da próxima vez) */
  signIn(email: string, password: string, remember?: boolean): Promise<string | null>
  signUp(name: string, email: string, password: string, remember?: boolean): Promise<'ok' | 'confirm' | { error: string }>
  /** valor atual de "Manter conectado", para a caixa da tela de entrada */
  remember: boolean
  sendRecovery(email: string): Promise<string | null>
  setNewPassword(password: string): Promise<string | null>
  finishRecovery(): void
  /** null = saiu; senão a mensagem. `force` sai mesmo sem enviar o que falta. */
  signOut(force?: boolean): Promise<string | null>
  /** null = levou; senão a mensagem */
  adoptLegacy(): Promise<string | null>
  dismissLegacy(): void
  legacyDismissed: boolean
  /** junta os add-ons e feeds padrão aos da conta; devolve quantos add-ons entraram */
  applyDefaults(): Promise<number>
  /** registra o aceite da versão atual dos Termos e da Política */
  acceptTerms(): Promise<string | null>
  updateName(name: string): Promise<string | null>
  /** null = o Supabase mandou o link de confirmação para o e-mail novo */
  changeEmail(email: string): Promise<string | null>
  /** tudo o que a conta guarda, para a pessoa baixar (LGPD, art. 18) */
  exportData(): Promise<object>
  /** apaga a conta e todos os dados dela; null = apagou */
  deleteAccount(): Promise<string | null>
}

const Ctx = createContext<AccountApi | null>(null)

/** Senhas novas. Quem já tem uma menor continua entrando com ela. */
export const MIN_PASSWORD = 8

/** Mensagens do Supabase em português, no tom do app. */
export function authMessage(err: { message?: string; code?: string } | null | undefined): string {
  const code = err?.code ?? ''
  const msg = (err?.message ?? '').toLowerCase()
  if (code === 'invalid_credentials' || msg.includes('invalid login')) return 'E-mail ou senha incorretos.'
  if (code === 'email_not_confirmed') return 'Confirme o seu e-mail antes de entrar: o link está na sua caixa de entrada.'
  if (code === 'user_already_exists' || msg.includes('already registered')) return 'Já existe uma conta com este e-mail. Entre com ela.'
  if (code === 'weak_password') return `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`
  if (code === 'same_password') return 'A senha nova precisa ser diferente da antiga.'
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit')
    return 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.'
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'Confira o e-mail digitado.'
  if (msg.includes('fetch') || msg.includes('network')) return 'Sem internet. Conecte e tente de novo.'
  return 'Não deu para entrar agora. Tente de novo.'
}

/** Sessão guardada neste computador, para abrir sem internet depois que o acesso venceu. */
function storedUser(client: SupabaseClient): User | null {
  const key = (client.auth as unknown as { storageKey?: string }).storageKey
  try {
    const raw = key ? authStorage().getItem(key) : null
    const user = raw ? (JSON.parse(raw) as { user?: User }).user : undefined
    return user?.id ? user : null
  } catch {
    return null
  }
}

/**
 * Quem entrou sem "Manter conectado" e fechou o app: a sessão já sumiu; some também a cópia local
 * da conta, para a próxima pessoa no computador. Mudanças ainda não enviadas ficam guardadas e vão
 * para a conta quando a mesma pessoa entrar de novo (outra conta apaga tudo ao entrar).
 */
function forgetLocalCopy() {
  try {
    const state = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as { pending?: object } | null
    if (state?.pending && Object.keys(state.pending).length) return
  } catch {
    // estado ilegível: some junto
  }
  clearKinds(localStorage)
  localStorage.removeItem(STATE_KEY)
}

const isPlayerWindow = () => typeof window !== 'undefined' && window.location.hash.startsWith('#/player')

export function AccountProvider({ children, client = supabase }: { children: ReactNode; client?: SupabaseClient | null }) {
  const [session, setSession] = useState<Session | null>(null)
  // sem internet e com o acesso vencido: a conta guardada, até a internet voltar
  const [offlineUser, setOfflineUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(!!client)
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [legacyDismissed, setLegacyDismissed] = useState(false)
  const [recoveryLink] = useState<Recovery | null>(() => (client ? recoveryFromUrl() : null))
  const [recovery, setRecovery] = useState<RecoveryState | null>(() =>
    !recoveryLink
      ? null
      : 'error' in recoveryLink
        ? { error: recoveryLink.error, email: null }
        : { error: null, email: tokenEmail(recoveryLink.access_token) },
  )
  const linkUsed = useRef(false)
  const syncRef = useRef<Sync | null>(null)

  useEffect(() => {
    if (!client) return
    let alive = true
    const { data } = client.auth.onAuthStateChange((event, s) => {
      if (!alive) return
      setSession(s)
      if (s || event === 'SIGNED_OUT') setOfflineUser(null)
    })
    void (async () => {
      const { data: got, error } = await client.auth.getSession()
      if (!alive) return
      setSession(got.session)
      if (!got.session && error && isAuthRetryableFetchError(error)) setOfflineUser(storedUser(client))
      // a janela do player tem um sessionStorage só dela, sempre vazio: lá, faltar a sessão não quer dizer que a pessoa saiu
      else if (!got.session && !remembers() && !isPlayerWindow()) forgetLocalCopy()
      setLoading(false)
    })()
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [client])

  const user = session?.user ?? offlineUser
  const userId = user?.id
  useEffect(() => {
    if (!client || !userId || isPlayerWindow()) return
    const sync = createSync({ remote: supabaseRemote(client, userId), userId })
    syncRef.current = sync
    const off = sync.onStatus(setStatus)
    setLegacyDismissed(false)
    void sync.start()
    return () => {
      off()
      sync.stop()
      if (syncRef.current === sync) syncRef.current = null
      setStatus(null)
    }
  }, [client, userId])

  const signIn = useCallback(
    async (email: string, password: string, remember = true) => {
      if (!client) return null
      setRemember(remember)
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      return error ? authMessage(error) : null
    },
    [client],
  )

  const signUp = useCallback(
    async (name: string, email: string, password: string, remember = true): Promise<'ok' | 'confirm' | { error: string }> => {
      if (!client) return 'ok'
      if (password.length < MIN_PASSWORD) return { error: `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.` }
      setRemember(remember)
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        // o aceite fica registrado na conta, com a versão e a hora
        options: { data: { name: name.trim(), terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() } },
      })
      if (error) return { error: authMessage(error) }
      // sem sessão na resposta: o Supabase pede confirmação do e-mail
      return data.session ? 'ok' : 'confirm'
    },
    [client],
  )

  const sendRecovery = useCallback(
    async (email: string) => {
      if (!client) return null
      const redirectTo =
        window.location.protocol.startsWith('http') ? `${window.location.origin}${window.location.pathname}` : SITE_URL
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo })
      return error ? authMessage(error) : null
    },
    [client],
  )

  const setNewPassword = useCallback(
    async (password: string) => {
      if (!client) return null
      if (password.length < MIN_PASSWORD) return `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`
      // só agora o link do e-mail entra na conta: abrir um link não pode trocar de conta sozinho
      if (recoveryLink && 'access_token' in recoveryLink && !linkUsed.current) {
        const { error } = await client.auth.setSession(recoveryLink)
        if (error) {
          if (isAuthRetryableFetchError(error)) return authMessage(error)
          const message = 'Este link não vale mais. Peça outro em "Esqueci a senha".'
          // sem isso a tela só ofereceria tentar o mesmo link de novo
          setRecovery({ error: message, email: null })
          return message
        }
        linkUsed.current = true
      }
      const { error } = await client.auth.updateUser({ password })
      return error ? authMessage(error) : null
    },
    [client, recoveryLink],
  )

  const signOut = useCallback(
    async (force = false) => {
      if (!client) return null
      const sync = syncRef.current
      if (sync && !(await sync.signOut(force))) {
        const { offline, rejected } = sync.status()
        if (offline) return 'Sem internet: suas mudanças ainda não foram enviadas. Conecte e tente de novo.'
        return rejected.length > 0
          ? 'A conta não aceitou parte dos seus dados. Sair agora apaga essa parte deste aparelho.'
          : 'Suas mudanças ainda estão sendo enviadas. Tente de novo em instantes.'
      }
      // só neste computador: as outras sessões da conta continuam
      await client.auth.signOut({ scope: 'local' })
      setOfflineUser(null)
      return null
    },
    [client],
  )

  const applyDefaults = useCallback(async () => {
    if (!client || !userId) return 0
    const d = await supabaseRemote(client, userId).fetchDefaults()
    const mine = loadAddons(localStorage)
    const urls = new Set(mine.map((a) => a.manifestUrl))
    // o mesmo add-on com outra configuração (Torrentio configurado) conta como já instalado
    const ids = new Set(mine.map((a) => a.id))
    let added = 0
    for (const a of d.addons ?? []) {
      if (urls.has(a.manifestUrl) || ids.has(a.id)) continue
      addAddon(localStorage, a)
      urls.add(a.manifestUrl)
      ids.add(a.id)
      added++
    }
    const feeds = new Set(loadFeeds(localStorage).map((f) => f.url))
    for (const f of d.feeds ?? []) if (!feeds.has(f.url)) addFeed(localStorage, f)
    if (d.feed_default && !getDefaultFeed(localStorage)) setDefaultFeed(localStorage, d.feed_default)
    return added
  }, [client, userId])

  const acceptTerms = useCallback(async () => {
    if (!client) return null
    const { error } = await client.auth.updateUser({
      data: { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() },
    })
    return error ? authMessage(error) : null
  }, [client])

  const updateName = useCallback(
    async (name: string) => {
      if (!client) return null
      if (!name.trim()) return 'Digite um nome.'
      const { error } = await client.auth.updateUser({ data: { name: name.trim() } })
      return error ? authMessage(error) : null
    },
    [client],
  )

  const changeEmail = useCallback(
    async (email: string) => {
      if (!client) return null
      const { error } = await client.auth.updateUser({ email: email.trim() })
      return error ? authMessage(error) : null
    },
    [client],
  )

  const exportData = useCallback(async () => {
    const u = user
    const local = Object.fromEntries(SYNC_KINDS.map((k) => [k, readKind(localStorage, k) ?? null]))
    let account: unknown = null
    let room: unknown = null
    if (client && u) {
      const rows = await supabaseRemote(client, u.id).fetchAll().catch(() => null)
      account = rows && Object.fromEntries(rows.map((r) => [r.kind, { data: r.data, updated_at: r.updated_at }]))
      const found = await client.from('salas_discord').select('app_id, sala, updated_at').eq('user_id', u.id).maybeSingle()
      room = found.data
    }
    return {
      gerado_em: new Date().toISOString(),
      conta: u
        ? {
            id: u.id,
            email: u.email,
            nome: (u.user_metadata as { name?: string } | undefined)?.name ?? null,
            criada_em: u.created_at,
            termos_aceitos: (u.user_metadata as { terms_version?: string } | undefined)?.terms_version ?? null,
            termos_aceitos_em: (u.user_metadata as { terms_accepted_at?: string } | undefined)?.terms_accepted_at ?? null,
          }
        : null,
      dados_no_servidor: account,
      sala_do_discord: room,
      copia_neste_computador: local,
    }
  }, [client, user])

  const deleteAccount = useCallback(async () => {
    if (!client) return null
    const { error } = await client.rpc('delete_my_account')
    if (error) return 'Não deu para excluir a conta agora. Confira a internet e tente de novo.'
    syncRef.current?.stop()
    clearKinds(localStorage)
    for (const key of [STATE_KEY, OWNER_KEY, LEGACY_KEY]) localStorage.removeItem(key)
    await client.auth.signOut({ scope: 'local' })
    setOfflineUser(null)
    return null
  }, [client])

  const api = useMemo<AccountApi>(() => {
    const email = user?.email ?? ''
    const meta = user?.user_metadata as { name?: unknown; terms_version?: unknown } | undefined
    return {
      enabled: !!client,
      loading,
      account: user
        ? {
            id: user.id,
            email,
            name: typeof meta?.name === 'string' && meta.name ? meta.name : email.split('@')[0],
            termsVersion: typeof meta?.terms_version === 'string' ? meta.terms_version : null,
            createdAt: user.created_at ?? null,
            offline: !session,
          }
        : null,
      sync: status,
      recovery,
      signIn,
      signUp,
      remember: remembers(),
      sendRecovery,
      setNewPassword,
      finishRecovery: () => {
        setRecovery(null)
        if (window.location.hash.startsWith('#/nova-senha')) window.location.hash = '#/'
      },
      signOut,
      adoptLegacy: async () =>
        (await syncRef.current?.adoptLegacy()) === false
          ? 'Sem internet: não deu para juntar agora. Conecte e tente de novo.'
          : null,
      dismissLegacy: () => setLegacyDismissed(true),
      legacyDismissed,
      applyDefaults,
      acceptTerms,
      updateName,
      changeEmail,
      exportData,
      deleteAccount,
    }
  }, [
    client,
    loading,
    user,
    status,
    recovery,
    signIn,
    signUp,
    sendRecovery,
    setNewPassword,
    signOut,
    legacyDismissed,
    applyDefaults,
    acceptTerms,
    updateName,
    changeEmail,
    exportData,
    deleteAccount,
  ])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

const NO_ACCOUNTS: AccountApi = {
  enabled: false,
  loading: false,
  account: null,
  sync: null,
  recovery: null,
  signIn: async () => null,
  remember: true,
  signUp: async () => 'ok',
  sendRecovery: async () => null,
  setNewPassword: async () => null,
  finishRecovery: () => {},
  signOut: async () => null,
  adoptLegacy: async () => null,
  dismissLegacy: () => {},
  legacyDismissed: true,
  applyDefaults: async () => 0,
  acceptTerms: async () => null,
  updateName: async () => null,
  changeEmail: async () => null,
  exportData: async () => ({}),
  deleteAccount: async () => null,
}

/** A conta; fora do AccountProvider (testes de componentes), o app sem contas. */
export function useAccount(): AccountApi {
  return useContext(Ctx) ?? NO_ACCOUNTS
}

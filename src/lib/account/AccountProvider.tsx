import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError, type Session, type SupabaseClient, type User } from '@supabase/supabase-js'
import { addAddon, loadAddons } from '../addons'
import { addFeed, getDefaultFeed, loadFeeds, setDefaultFeed } from '../feeds'
import { recoveryFromUrl, SITE_URL, supabase, type Recovery } from './client'
import { supabaseRemote } from './remote'
import { createSync, type Sync, type SyncStatus } from './sync'

export interface Account {
  id: string
  email: string
  name: string
}

export interface AccountApi {
  /** há Supabase configurado: o app pede login */
  enabled: boolean
  loading: boolean
  account: Account | null
  sync: SyncStatus | null
  /** veio de um link de troca de senha: a página de senha nova manda */
  recovery: { error: string | null } | null
  signIn(email: string, password: string): Promise<string | null>
  signUp(name: string, email: string, password: string): Promise<'ok' | 'confirm' | { error: string }>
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
}

const Ctx = createContext<AccountApi | null>(null)

export const MIN_PASSWORD = 6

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
    const raw = key ? localStorage.getItem(key) : null
    const user = raw ? (JSON.parse(raw) as { user?: User }).user : undefined
    return user?.id ? user : null
  } catch {
    return null
  }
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
  const [recovery, setRecovery] = useState<{ error: string | null } | null>(() =>
    recoveryLink ? { error: 'error' in recoveryLink ? recoveryLink.error : null } : null,
  )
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
      if (recoveryLink && 'access_token' in recoveryLink) {
        const { error } = await client.auth.setSession(recoveryLink)
        if (error && alive) setRecovery({ error: 'Este link não vale mais. Peça outro em "Esqueci a senha".' })
      }
      const { data: got, error } = await client.auth.getSession()
      if (!alive) return
      setSession(got.session)
      if (!got.session && error && isAuthRetryableFetchError(error)) setOfflineUser(storedUser(client))
      setLoading(false)
    })()
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [client, recoveryLink])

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
    async (email: string, password: string) => {
      if (!client) return null
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      return error ? authMessage(error) : null
    },
    [client],
  )

  const signUp = useCallback(
    async (name: string, email: string, password: string): Promise<'ok' | 'confirm' | { error: string }> => {
      if (!client) return 'ok'
      if (password.length < MIN_PASSWORD) return { error: `A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.` }
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() } },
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
      const { error } = await client.auth.updateUser({ password })
      return error ? authMessage(error) : null
    },
    [client],
  )

  const signOut = useCallback(
    async (force = false) => {
      if (!client) return null
      const sync = syncRef.current
      if (sync && !(await sync.signOut(force))) {
        return 'Sem internet: suas mudanças ainda não foram enviadas. Conecte e tente de novo.'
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

  const api = useMemo<AccountApi>(() => {
    const email = user?.email ?? ''
    const meta = user?.user_metadata as { name?: unknown } | undefined
    return {
      enabled: !!client,
      loading,
      account: user
        ? { id: user.id, email, name: typeof meta?.name === 'string' && meta.name ? meta.name : email.split('@')[0] }
        : null,
      sync: status,
      recovery,
      signIn,
      signUp,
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
    }
  }, [client, loading, user, status, recovery, signIn, signUp, sendRecovery, setNewPassword, signOut, legacyDismissed, applyDefaults])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

const NO_ACCOUNTS: AccountApi = {
  enabled: false,
  loading: false,
  account: null,
  sync: null,
  recovery: null,
  signIn: async () => null,
  signUp: async () => 'ok',
  sendRecovery: async () => null,
  setNewPassword: async () => null,
  finishRecovery: () => {},
  signOut: async () => null,
  adoptLegacy: async () => null,
  dismissLegacy: () => {},
  legacyDismissed: true,
  applyDefaults: async () => 0,
}

/** A conta; fora do AccountProvider (testes de componentes), o app sem contas. */
export function useAccount(): AccountApi {
  return useContext(Ctx) ?? NO_ACCOUNTS
}

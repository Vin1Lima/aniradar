// Cliente do Supabase. Sem as duas variáveis do .env.local, o app funciona como antes, sem contas.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { authStorage } from './remember'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Endereço do site do ViStream: o link do e-mail de troca de senha abre nele. */
export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://vin1lima.github.io/aniradar/'

export const supabase: SupabaseClient | null =
  url && key && import.meta.env.MODE !== 'test'
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          // segue o "Manter conectado" da tela de entrada
          storage: authStorage(),
          autoRefreshToken: true,
          // o app usa o # para as páginas: o link de troca de senha é lido à mão (recoveryFromUrl)
          detectSessionInUrl: false,
          // o link do e-mail abre no navegador, não no app que pediu: precisa do fluxo sem verificador
          flowType: 'implicit',
        },
      })
    : null

export type Recovery = { access_token: string; refresh_token: string } | { error: string }

/**
 * Link de troca de senha (#access_token=…&type=recovery): tira os dados do endereço, deixa a página
 * de senha nova no lugar e devolve os dados. null se o endereço não é um desses links.
 */
export function recoveryFromUrl(loc: Location = window.location, history: History = window.history): Recovery | null {
  const hash = loc.hash.replace(/^#\/?/, '')
  if (!/(^|&)(access_token|error)=/.test(hash)) return null
  const p = new URLSearchParams(hash)
  history.replaceState(null, '', `${loc.pathname}${loc.search}#/nova-senha`)
  const access_token = p.get('access_token')
  const refresh_token = p.get('refresh_token')
  if (access_token && refresh_token && p.get('type') === 'recovery') return { access_token, refresh_token }
  return {
    error:
      p.get('error_code') === 'otp_expired'
        ? 'Este link já foi usado ou expirou. Peça outro em "Esqueci a senha".'
        : 'Este link não vale mais. Peça outro em "Esqueci a senha".',
  }
}

import { render, waitFor } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ADDONS_KEY } from '../addons'
import { AccountProvider } from './AccountProvider'
import { setRemember } from './remember'

/** Uma janela sem sessão: é o que a janela do player vê quando a pessoa entrou sem "Manter conectado". */
function clientWithoutSession() {
  const getSession = vi.fn(async () => ({ data: { session: null }, error: null }))
  const client = {
    auth: { getSession, onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  } as unknown as SupabaseClient
  return { client, getSession }
}

beforeEach(() => {
  localStorage.clear()
  setRemember(false)
  localStorage.setItem(ADDONS_KEY, '[{"id":"t"}]')
})
afterEach(() => {
  window.location.hash = ''
})

it('sem "Manter conectado" e sem sessão, a cópia local da conta some ao abrir o app', async () => {
  const { client } = clientWithoutSession()
  render(<AccountProvider client={client}>x</AccountProvider>)
  await waitFor(() => expect(localStorage.getItem(ADDONS_KEY)).toBeNull())
})

it('a janela do player não apaga a cópia local: quem tem a sessão é a janela principal', async () => {
  window.location.hash = '#/player'
  const { client, getSession } = clientWithoutSession()
  render(<AccountProvider client={client}>x</AccountProvider>)
  await waitFor(() => expect(getSession).toHaveBeenCalled())
  await new Promise((r) => setTimeout(r, 30))
  expect(localStorage.getItem(ADDONS_KEY)).toBe('[{"id":"t"}]')
})

import type { SupabaseClient } from '@supabase/supabase-js'
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DesktopBridge } from '../lib/desktop'
import { PARTY_OFF } from '../lib/party'
import type { PartyState } from '../lib/party'
import { PREFS_KEY } from '../lib/prefs'
import PartyAddress from './PartyAddress'

const APP = '123456789012345678'
const on: PartyState = { status: 'on', address: 'a-b.trycloudflare.com', viewers: 0, video: 'none' }
let push: (s: PartyState) => void
const fixed = vi.fn(async () => {})
const rpc = vi.fn(async () => ({ error: null as unknown }))
const client = { rpc } as unknown as SupabaseClient

beforeEach(() => {
  vi.clearAllMocks()
  rpc.mockResolvedValue({ error: null })
  localStorage.setItem(PREFS_KEY, JSON.stringify({ discord: true, discordApp: APP }))
  window.aniradar = {
    desktop: true,
    party: { state: async () => PARTY_OFF, fixed, onState: (cb: typeof push) => ((push = cb), () => {}) },
  } as unknown as DesktopBridge
})
afterEach(() => {
  localStorage.clear()
  delete window.aniradar
})

it('anota a sala quando abre, uma vez só, e apaga quando fecha', async () => {
  render(<PartyAddress client={client} />)
  act(() => push(on))
  await waitFor(() => expect(fixed).toHaveBeenCalledWith(true))
  act(() => push({ ...on, viewers: 3 }))
  expect(rpc).toHaveBeenCalledTimes(1)
  expect(rpc).toHaveBeenCalledWith('anotar_sala', { p_app: APP, p_sala: 'a-b' })
  act(() => push(PARTY_OFF))
  await waitFor(() => expect(rpc).toHaveBeenLastCalledWith('anotar_sala', { p_app: APP, p_sala: null }))
})

it('o banco recusou (tabela ainda não existe): avisa, para o painel mostrar o jeito manual', async () => {
  rpc.mockResolvedValue({ error: { code: 'PGRST202' } })
  render(<PartyAddress client={client} />)
  act(() => push(on))
  await waitFor(() => expect(fixed).toHaveBeenCalledWith(false))
})

it('sem o código do aplicativo, não anota nada', async () => {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ discord: true }))
  render(<PartyAddress client={client} />)
  act(() => push(on))
  await act(async () => {})
  expect(rpc).not.toHaveBeenCalled()
})

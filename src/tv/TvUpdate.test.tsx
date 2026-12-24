// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TvScreen, TvStore } from './bridge'
import { createKeys } from './keys'
import { TvContext } from './tv'
import type { Tv } from './tv'
import TvUpdate, { TvUpdateStatus } from './TvUpdate'
import type { TvUpdate as Update } from './update'

const api = vi.hoisted(() => ({ findUpdate: vi.fn(), installUpdate: vi.fn(), restart: vi.fn() }))
vi.mock('./update', () => ({ findUpdate: api.findUpdate, installUpdate: api.installUpdate }))
vi.mock('./tizen', () => ({ restart: api.restart }))

const NEW = { version: '0.9.0', byPc: false } as Update
let session: TvScreen['session']
let watchers: (() => void)[]
const show = async (el = <TvUpdate />) => {
  watchers = []
  const store = { get: () => ({ session }), subscribe: (cb: () => void) => (watchers.push(cb), () => {}) } as unknown as TvStore
  const tv = { store, keys: createKeys(), focus: { ensure: () => {} } } as unknown as Tv
  const view = render(<TvContext.Provider value={tv}>{el}</TvContext.Provider>)
  await act(async () => {})
  return view
}
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))

beforeEach(() => {
  localStorage.clear()
  session = null
  api.findUpdate.mockReset().mockResolvedValue(NEW)
  api.installUpdate.mockReset().mockResolvedValue(undefined)
  api.restart.mockReset()
})

it('pergunta ao abrir; aceitando, baixa e reabre', async () => {
  await show()
  expect(screen.getByRole('dialog')).toHaveTextContent('ViStream 0.9.0 disponível')
  await click('Atualizar agora')
  expect(api.installUpdate).toHaveBeenCalledWith(NEW)
  expect(api.restart).toHaveBeenCalled()
})

it('"Agora não" pergunta de novo na próxima abertura', async () => {
  const { unmount } = await show()
  await click('Agora não')
  expect(screen.queryByRole('dialog')).toBeNull()
  unmount()
  await show()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('download que falha diz por quê e deixa tentar de novo', async () => {
  api.installUpdate.mockRejectedValueOnce(new Error('O download não terminou.'))
  await show()
  await click('Atualizar agora')
  expect(screen.getByRole('dialog')).toHaveTextContent('O download não terminou.')
  expect(api.restart).not.toHaveBeenCalled()
  await click('Tentar de novo')
  expect(api.restart).toHaveBeenCalled()
})

it('não aparece por cima do vídeo: espera ele fechar', async () => {
  session = { title: 'Ep 1' }
  await show()
  expect(screen.queryByRole('dialog')).toBeNull()
  session = null
  act(() => watchers.forEach((w) => w()))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('a que só entra pelo PC é avisada uma vez, sem botão de atualizar', async () => {
  api.findUpdate.mockResolvedValue({ ...NEW, byPc: true })
  const { unmount } = await show()
  expect(screen.queryByRole('button', { name: 'Atualizar agora' })).toBeNull()
  await click('Entendi')
  unmount()
  await show()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('sem internet não incomoda; em Ajustes, diz que não conseguiu', async () => {
  api.findUpdate.mockRejectedValue(new Error('rede'))
  const { unmount } = await show()
  expect(screen.queryByRole('dialog')).toBeNull()
  unmount()
  await show(<TvUpdateStatus />)
  await click('Procurar atualização')
  expect(screen.getByRole('status')).toHaveTextContent('Não consegui procurar agora')
  api.findUpdate.mockResolvedValue(NEW)
  await click('Procurar atualização')
  await click('Atualizar agora')
  expect(api.restart).toHaveBeenCalled()
})

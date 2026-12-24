import { beforeEach, expect, it, vi } from 'vitest'
import type { MpvEvent } from '../lib/desktop'
import { INITIAL_STATE } from '../lib/playerState'
import { createTvBridge } from './bridge'
import type { TvPlayerEvents } from './player'

let hooks: TvPlayerEvents
const player = { get: () => ({ state: INITIAL_STATE, lines: { top: [], bottom: [] } }), subscribe: () => () => {}, open: vi.fn(), command: vi.fn(), close: vi.fn(), hide: vi.fn(), show: vi.fn() }
const service = { wake: vi.fn(async () => true), supported: vi.fn(() => true), problem: () => null }
const make = () => {
  const { bridge, store } = createTvBridge((h) => ((hooks = h), player), service, 'http://127.0.0.1:8787')
  const events: MpvEvent[] = []
  bridge.mpv.onEvent((e) => events.push(e))
  return { bridge, store, events }
}
beforeEach(() => vi.clearAllMocks())

it('diz que é a TV, com player sempre pronto', async () => {
  const { bridge } = make()
  expect(bridge.desktop).toBe(true)
  expect(bridge.platform).toBe('tv')
  expect((await bridge.mpv.status()).found).toBe(true)
  service.supported.mockReturnValue(false)
  expect(bridge.torrents!()).toBe(false)
})

it('preparar abre a tela já carregando; tocar abre o vídeo; começou, avisa', async () => {
  const { bridge, store, events } = make()
  await bridge.mpv.prepare({ title: 'Ep 1', next: 'Ep 2' })
  expect(store.get().session).toMatchObject({ title: 'Ep 1', next: 'Ep 2' })
  expect(player.close).toHaveBeenCalled()
  await bridge.mpv.play({ url: 'u', title: 'Ep 1', start: 30, dub: true, subFiles: ['s'] })
  expect(player.open).toHaveBeenCalledWith({ url: 'u', title: 'Ep 1', start: 30, dub: true, subFiles: ['s'] })
  expect(store.get().session).toMatchObject({ next: 'Ep 2', start: 30 })
  hooks.onStarted()
  expect(events).toEqual([{ type: 'started' }])
})

it('erro chega ao app (que tenta outra versão) e à tela', () => {
  const { bridge, store, events } = make()
  void bridge.mpv.prepare({ title: 'Ep 1' })
  hooks.onError('ruim')
  expect(events).toEqual([{ type: 'error', message: 'ruim' }])
  expect(store.get().error).toBe('ruim')
  void bridge.mpv.prepare({ title: 'Ep 1' })
  expect(store.get().error).toBeNull()
})

it('sair pelo controle fecha e avisa; o app mandando parar não avisa', async () => {
  vi.useFakeTimers()
  const { bridge, store, events } = make()
  void bridge.mpv.prepare({ title: 'Ep 1' })
  store.leave()
  expect(store.get().session).toBeNull()
  expect(events).toEqual([{ type: 'closed' }])
  void bridge.mpv.prepare({ title: 'Ep 1' })
  void bridge.mpv.stop()
  vi.runAllTimers()
  expect(store.get().session).toBeNull()
  expect(events).toHaveLength(1)
  vi.useRealTimers()
})

it('na troca de versão a tela do player não pisca: parar e preparar em seguida', () => {
  vi.useFakeTimers()
  const { bridge, store } = make()
  void bridge.mpv.prepare({ title: 'Ep 1' })
  const seen: unknown[] = []
  store.subscribe(() => seen.push(store.get().session?.title ?? null))
  void bridge.mpv.stop()
  void bridge.mpv.prepare({ title: 'Ep 2' })
  vi.runAllTimers()
  expect(seen).toEqual(['Ep 2'])
  vi.useRealTimers()
})

it('os trechos de pular valem só para o vídeo deles', () => {
  const { bridge, store } = make()
  void bridge.mpv.prepare({ title: 'Ep 1' })
  void bridge.mpv.parts!({ title: 'Ep 1', parts: [], auto: true })
  expect(store.get().skip?.auto).toBe(true)
  store.next()
})

it('o painel do episódio anterior sai um pouco depois: a tela não pisca e os trechos do novo ficam', () => {
  vi.useFakeTimers()
  const { bridge, store } = make()
  void bridge.mpv.prepare({ title: 'Ep 2' })
  void bridge.mpv.parts!({ title: 'Ep 2', parts: [], auto: true })
  const seen: unknown[] = []
  store.subscribe(() => seen.push(store.get().session?.title ?? null))
  void bridge.mpv.stop()
  vi.advanceTimersByTime(100)
  void bridge.mpv.prepare({ title: 'Ep 2' })
  vi.runAllTimers()
  expect(seen).toEqual(['Ep 2'])
  expect(store.get().skip?.auto).toBe(true)
  vi.useRealTimers()
})

import { beforeEach, expect, it, vi } from 'vitest'
import { androidBridge, type ViStreamPlugin } from './android'
import { RESUME_KEY } from './resume'

type Listener = (data: unknown) => void

function fakePlugin() {
  const listeners: Record<string, Listener[]> = {}
  const plugin: ViStreamPlugin = {
    helperUrl: vi.fn(async () => ({ url: 'http://127.0.0.1:41234' })),
    prepare: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    show: vi.fn(async () => {}),
    parts: vi.fn(async () => {}),
    updateState: vi.fn(async () => ({ status: 'latest' as const, current: '0.5.0' })),
    updateCheck: vi.fn(async () => ({ status: 'checking' as const, current: '0.5.0' })),
    updateDownload: vi.fn(async () => ({ ok: true })),
    updateInstall: vi.fn(async () => ({ ok: true })),
    extensionsState: vi.fn(async () => ({ status: 'missing' as const })),
    extensionsInstall: vi.fn(async () => ({ ok: true })),
    addListener: vi.fn(async (event: string, cb: Listener) => {
      ;(listeners[event] ??= []).push(cb)
      return {
        remove: async () => {
          listeners[event] = listeners[event].filter((l) => l !== cb)
        },
      }
    }),
  }
  const emit = (event: string, data: unknown) => (listeners[event] ?? []).forEach((l) => l(data))
  return { plugin, emit, listeners }
}

beforeEach(() => localStorage.clear())

it('apresenta o celular como app com player nativo e o ajudante do próprio celular', async () => {
  const { plugin } = fakePlugin()
  const bridge = await androidBridge(plugin)
  expect(bridge.platform).toBe('android')
  expect(bridge.desktop).toBe(true)
  expect(bridge.helperUrl).toBe('http://127.0.0.1:41234')
  expect(await bridge.mpv.status()).toEqual({ found: true })
})

it('repassa ao player nativo o preparo, o vídeo e o fechar', async () => {
  const { plugin } = fakePlugin()
  const bridge = await androidBridge(plugin)
  await bridge.mpv.prepare({ title: 'Sintel', searching: true })
  await bridge.mpv.play({ url: 'http://127.0.0.1:41234/stream/abc/0', title: 'Sintel', start: 90 })
  await bridge.mpv.stop()
  expect(plugin.prepare).toHaveBeenCalledWith({ title: 'Sintel', searching: true })
  expect(plugin.play).toHaveBeenCalledWith({ url: 'http://127.0.0.1:41234/stream/abc/0', title: 'Sintel', start: 90 })
  expect(plugin.stop).toHaveBeenCalled()
})

it('repassa os trechos de pular ao plugin', async () => {
  const { plugin } = fakePlugin()
  const info = { title: 'Ep 1', parts: [{ kind: 'intro' as const, start: 1, end: 91 }], auto: true }
  await (await androidBridge(plugin)).mpv.parts!(info)
  expect(plugin.parts).toHaveBeenCalledWith(info)
})

it('os eventos do player chegam às telas e param de chegar ao desligar', async () => {
  const { plugin, emit } = fakePlugin()
  const bridge = await androidBridge(plugin)
  const got: unknown[] = []
  const off = bridge.mpv.onEvent((ev) => got.push(ev))
  emit('mpv', { type: 'started' })
  emit('mpv', { type: 'next' })
  off()
  await Promise.resolve()
  emit('mpv', { type: 'closed' })
  expect(got).toEqual([{ type: 'started' }, { type: 'next' }])
})

it('a posição que o player nativo manda vira o ponto de retomada', async () => {
  const { emit, plugin } = fakePlugin()
  await androidBridge(plugin)
  emit('progress', { key: 'Sintel', time: 300, duration: 888 })
  const saved = JSON.parse(localStorage.getItem(RESUME_KEY) ?? '{}')
  expect(saved.Sintel).toMatchObject({ time: 300, duration: 888 })
})

it('a atualização do celular usa o mesmo formato do PC', async () => {
  const { plugin, emit } = fakePlugin()
  const bridge = await androidBridge(plugin)
  expect(await bridge.updates!.state()).toEqual({ status: 'latest', current: '0.5.0' })
  const states: unknown[] = []
  bridge.updates!.onState((s) => states.push(s))
  emit('update', { status: 'available', current: '0.5.0', version: '0.6.0' })
  expect(states).toEqual([{ status: 'available', current: '0.5.0', version: '0.6.0' }])
  expect(await bridge.updates!.download()).toBe(true)
  expect(plugin.updateDownload).toHaveBeenCalled()
})

it('instala o app das fontes em português e acompanha o andamento', async () => {
  const { plugin, emit } = fakePlugin()
  const { extensions } = await androidBridge(plugin)
  const got: unknown[] = []
  extensions!.onState((s) => got.push(s))
  expect(await extensions!.state()).toEqual({ status: 'missing' })
  expect(await extensions!.install()).toBe(true)
  emit('extensions', { status: 'downloading', percent: 10 })
  expect(got).toEqual([{ status: 'downloading', percent: 10 }])
})

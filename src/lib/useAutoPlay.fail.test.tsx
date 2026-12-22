import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopBridge, MpvEvent } from './desktop'
import type { Gathered } from './sources'
import type { Version } from './versions'

const helper = vi.hoisted(() => ({
  helperOnline: vi.fn<() => Promise<boolean>>(),
  addTorrent: vi.fn<(s: { magnet: string }) => Promise<string>>(),
  removeTorrent: vi.fn<(hash: string) => Promise<void>>(),
}))
vi.mock('./helper', () => helper)

import { useAutoPlay } from './useAutoPlay'
import type { PlayTarget } from './useAutoPlay'

const version = (n: number): Version => ({
  key: `v${n}`,
  source: 'Torrentio',
  title: `Versão ${n} 1080p`,
  details: [],
  // a de número menor tem mais seeds: vem antes na fila
  seeders: 100 - n * 20,
  magnet: `magnet:?xt=urn:btih:${String(n).repeat(40)}`,
})
const hash = (n: number) => String(n).repeat(40)
const found = (...ns: number[]): Gathered => ({ versions: ns.map(version), failed: [], noKitsu: false })
const target = (n: number): PlayTarget => ({ key: String(n), title: `Ep ${n}`, label: `o episódio ${n}` })

/** Promessa que o teste resolve quando quiser. */
function later<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}

let mpv: DesktopBridge['mpv']
let listeners: Set<(ev: MpvEvent) => void>
const emit = (ev: MpvEvent) => act(() => [...listeners].forEach((l) => l(ev)))

beforeEach(() => {
  localStorage.clear()
  for (const fn of Object.values(helper)) fn.mockReset()
  helper.helperOnline.mockResolvedValue(true)
  helper.addTorrent.mockImplementation(async (s) => s.magnet.slice(-40))
  helper.removeTorrent.mockResolvedValue()
  listeners = new Set()
  mpv = {
    status: vi.fn(),
    choose: vi.fn(),
    prepare: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    show: vi.fn(async () => {}),
    onEvent: vi.fn((cb: (ev: MpvEvent) => void) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    }),
  }
  window.aniradar = { desktop: true, helperUrl: 'http://h', mpv, player: {} as DesktopBridge['player'] }
})
afterEach(() => {
  delete window.aniradar
})

describe('a versão falhou', () => {
  it('o torrent não abre: passa para a próxima da fila, avisando', async () => {
    helper.addTorrent.mockRejectedValueOnce(new Error('torrent inválido'))
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2)))
    expect(result.current.active?.infoHash).toBe(hash(2))
    expect(result.current.current?.version.key).toBe('v2')
    expect(result.current.notice).toContain('Tentando a próxima: “Versão 2 1080p”')
    expect(result.current.error).toBeNull()
  })

  it('nenhuma abre: fecha o player, mostra o motivo e a lista', async () => {
    helper.addTorrent.mockRejectedValue(new Error('torrent inválido'))
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2)))
    expect(helper.addTorrent).toHaveBeenCalledTimes(2)
    expect(result.current.error).toMatch(/Nenhuma das versões começou a tocar agora.*torrent inválido/)
    expect(result.current.open).toBe('1')
    expect(result.current.session).toBeNull()
    expect(result.current.starting).toBe(false)
    expect(mpv.stop).toHaveBeenCalled()
  })

  it('ajudante desligado não é culpa da versão: não percorre a fila', async () => {
    helper.helperOnline.mockResolvedValue(false)
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2, 3)))
    expect(helper.helperOnline).toHaveBeenCalledTimes(1)
    expect(result.current.error).toMatch(/O ajudante está desligado/)
    expect(mpv.stop).toHaveBeenCalled()
  })

  it.each([409, 507])('recusa do aparelho (%i) também não percorre a fila', async (status) => {
    helper.addTorrent.mockRejectedValue(Object.assign(new Error('motivo do celular'), { status }))
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2, 3)))
    expect(helper.addTorrent).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBe('motivo do celular')
  })

  it('escolhida à mão: mostra o motivo e reabre a lista', async () => {
    helper.addTorrent.mockRejectedValueOnce(new Error('torrent inválido'))
    const { result } = renderHook(() => useAutoPlay())
    await act(async () => result.current.choose(target(1), version(1)))
    expect(result.current.error).toBe('torrent inválido')
    expect(result.current.open).toBe('1')
    expect(mpv.stop).toHaveBeenCalled()
  })

  it('o aviso do player antigo não pula a versão que está abrindo', async () => {
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2, 3)))
    const slow = later<string>()
    helper.addTorrent.mockReturnValueOnce(slow.promise)
    act(() => result.current.onStall())
    act(() => result.current.onStall())
    await act(async () => slow.resolve(hash(2)))
    expect(result.current.active?.infoHash).toBe(hash(2))
    expect(helper.addTorrent).toHaveBeenCalledTimes(2)
  })
})

describe('cancelar', () => {
  it('sair da tela durante a busca não abre o player depois', async () => {
    const search = later<Gathered>()
    const { result, unmount } = renderHook(() => useAutoPlay())
    act(() => void result.current.autoPlay(target(1), () => search.promise))
    unmount()
    await act(async () => search.resolve(found(1)))
    expect(mpv.prepare).not.toHaveBeenCalled()
    expect(helper.addTorrent).not.toHaveBeenCalled()
  })

  it('sair da tela com o torrent abrindo fecha o player e tira o torrent', async () => {
    const slow = later<string>()
    helper.addTorrent.mockReturnValueOnce(slow.promise)
    const { result, unmount } = renderHook(() => useAutoPlay())
    await act(async () => void result.current.autoPlay(target(1), async () => found(1)))
    expect(mpv.prepare).toHaveBeenCalled()
    unmount()
    expect(mpv.stop).toHaveBeenCalled()
    await act(async () => slow.resolve(hash(1)))
    expect(helper.removeTorrent).toHaveBeenCalledWith(hash(1))
  })

  it('fechar o player com o torrent abrindo cancela', async () => {
    const slow = later<string>()
    helper.addTorrent.mockReturnValueOnce(slow.promise)
    const { result } = renderHook(() => useAutoPlay())
    await act(async () => void result.current.autoPlay(target(1), async () => found(1)))
    emit({ type: 'closed' })
    expect(result.current.starting).toBe(false)
    await act(async () => slow.resolve(hash(1)))
    expect(result.current.active).toBeNull()
    expect(helper.removeTorrent).toHaveBeenCalledWith(hash(1))
  })

  it('fechar o player procurando o próximo episódio não o reabre', async () => {
    const search = later<Gathered>()
    const next = { target: target(2), gather: () => search.promise }
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1), (t) => (t.key === '1' ? next : null)))
    act(() => result.current.playNext())
    expect(result.current.searching).toBe('2')
    vi.mocked(mpv.prepare).mockClear()
    // o player da tela é quem ouve o "fechou" e chama stop
    act(() => result.current.stop())
    expect(result.current.searching).toBeNull()
    await act(async () => search.resolve(found(2)))
    expect(mpv.prepare).not.toHaveBeenCalled()
    expect(result.current.active).toBeNull()
  })

  it('escolher outra versão enquanto a primeira abre: vale a última', async () => {
    const slow = later<string>()
    helper.addTorrent.mockReturnValueOnce(slow.promise)
    const { result } = renderHook(() => useAutoPlay())
    await act(async () => result.current.choose(target(1), version(1)))
    await act(async () => result.current.choose(target(1), version(2)))
    await act(async () => slow.resolve(hash(1)))
    await waitFor(() => expect(result.current.active?.infoHash).toBe(hash(2)))
    expect(result.current.current?.version.key).toBe('v2')
    expect(helper.removeTorrent).not.toHaveBeenCalledWith(hash(2))
  })
})

describe('pedir o próximo enquanto outra versão abre', () => {
  const nextOf = (gather: () => Promise<Gathered>) => (t: PlayTarget) =>
    t.key === '1' ? { target: target(2), gather } : null

  it('o próximo sem versões: nada fica preso e a versão antiga não abre', async () => {
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2), nextOf(async () => found())))
    const slow = later<string>()
    helper.addTorrent.mockReturnValueOnce(slow.promise)
    act(() => result.current.onStall())
    expect(result.current.starting).toBe(true)
    await act(async () => result.current.playNext())
    await act(async () => slow.resolve(hash(2)))
    expect(result.current.starting).toBe(false)
    expect(result.current.searching).toBeNull()
    expect(result.current.active).toBeNull()
  })

  it('durante a busca do próximo, o vídeo antigo que trava não a cancela', async () => {
    const search = later<Gathered>()
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(target(1), async () => found(1, 2), nextOf(() => search.promise)))
    act(() => result.current.playNext())
    act(() => result.current.onStall())
    await act(async () => search.resolve(found(3)))
    await waitFor(() => expect(result.current.active?.infoHash).toBe(hash(3)))
    expect(result.current.session?.target.key).toBe('2')
  })
})

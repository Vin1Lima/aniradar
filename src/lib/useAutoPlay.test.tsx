import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopBridge } from './desktop'
import type { Gathered } from './sources'
import type { Version } from './versions'

vi.mock('./helper', () => ({
  helperOnline: vi.fn(async () => true),
  addTorrent: vi.fn(async (s: { magnet: string }) => s.magnet.slice(-40)),
  removeTorrent: vi.fn(async () => {}),
}))

vi.mock('./skip', () => ({ fetchParts: vi.fn() }))

import { fetchParts } from './skip'
import { useAutoPlay } from './useAutoPlay'
import type { NextOf, PlayTarget } from './useAutoPlay'
import { playedFilms } from './seen'
import { loadWatched } from './watched'

const version = (n: number): Version => ({
  key: `v${n}`,
  source: 'Torrentio',
  title: `Série S01E0${n} 1080p`,
  details: [],
  seeders: 50,
  magnet: `magnet:?xt=urn:btih:${String(n).repeat(40)}`,
})
const found = (n: number): Gathered => ({ versions: [version(n)], failed: [], noKitsu: false })
const target = (n: number): PlayTarget => ({ key: String(n), title: `Série — Ep ${n}`, label: `o episódio ${n}` })

// episódios 1 a 3 já saíram
const gathers = [1, 2, 3, 4].map((n) => vi.fn(async () => found(n)))
const nextOf: NextOf = (t) => {
  const n = Number(t.key) + 1
  return n <= 3 ? { target: target(n), gather: gathers[n - 1] } : null
}

let mpv: DesktopBridge['mpv']
beforeEach(() => {
  mpv = {
    status: vi.fn(),
    choose: vi.fn(),
    prepare: vi.fn(async () => {}),
    play: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    show: vi.fn(async () => {}),
    onEvent: vi.fn(() => () => {}),
  }
  window.aniradar = { desktop: true, helperUrl: 'http://h', mpv, player: {} as DesktopBridge['player'] }
})
afterEach(() => {
  delete window.aniradar
})

it('sabe o próximo episódio e o player mostra qual é', async () => {
  const { result } = renderHook(() => useAutoPlay())
  await act(() => result.current.autoPlay(target(1), gathers[0], nextOf))
  expect(result.current.active?.title).toBe('Série — Ep 1')
  expect(result.current.next?.target.title).toBe('Série — Ep 2')
  expect(mpv.prepare).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Série — Ep 1', next: 'Série — Ep 2' }))
})

it('próximo pedido pelo player: o player mostra a busca e toca o episódio seguinte', async () => {
  const { result } = renderHook(() => useAutoPlay())
  await act(() => result.current.autoPlay(target(2), gathers[1], nextOf))
  act(() => result.current.playNext())
  expect(mpv.prepare).toHaveBeenCalledWith({ title: 'Série — Ep 3', resumeKey: 'Série — Ep 3', searching: true })
  await waitFor(() => expect(result.current.active?.title).toBe('Série — Ep 3'))
  // o 4 ainda não saiu
  expect(result.current.next).toBeNull()
})

describe('trechos de pular', () => {
  const part = { kind: 'intro' as const, start: 5, end: 95 }
  const withSkip = (n: number): PlayTarget => ({ ...target(n), skip: { malId: 7, episode: n } })
  beforeEach(() => {
    mpv.parts = vi.fn(async () => {})
    vi.mocked(fetchParts).mockReset().mockResolvedValue([part])
  })

  it('pede os trechos do episódio e manda ao player', async () => {
    localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ skipAuto: true }))
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(withSkip(1), gathers[0]))
    expect(fetchParts).toHaveBeenCalledWith({ malId: 7, episode: 1 })
    expect(mpv.parts).toHaveBeenCalledWith({ title: 'Série — Ep 1', parts: [part], auto: true })
    localStorage.clear()
  })

  it('trocou de episódio antes da resposta: não manda', async () => {
    let answer: (p: (typeof part)[]) => void = () => {}
    vi.mocked(fetchParts).mockReturnValueOnce(new Promise((r) => (answer = r)))
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(withSkip(1), gathers[0]))
    await act(() => result.current.autoPlay(target(2), gathers[1]))
    await act(async () => answer([part]))
    expect(vi.mocked(mpv.parts!).mock.calls.filter(([d]) => d.parts.length)).toEqual([])
  })

  it('sem trechos na internet, o player ainda sabe se pode pular sozinho pelos capítulos do arquivo', async () => {
    localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ skipAuto: true }))
    vi.mocked(fetchParts).mockResolvedValue([])
    const { result } = renderHook(() => useAutoPlay())
    await act(() => result.current.autoPlay(withSkip(1), gathers[0]))
    expect(mpv.parts).toHaveBeenLastCalledWith({ title: 'Série — Ep 1', parts: [], auto: true })
    // sem número no MyAnimeList nem no IMDb
    await act(() => result.current.autoPlay(target(2), gathers[1]))
    expect(mpv.parts).toHaveBeenLastCalledWith({ title: 'Série — Ep 2', parts: [], auto: true })
    localStorage.clear()
  })

  it('no site (sem player próprio), nada acontece', async () => {
    const { result } = renderHook(() => useAutoPlay())
    vi.mocked(fetchParts).mockClear()
    delete mpv.parts
    await act(() => result.current.autoPlay(withSkip(2), gathers[1]))
    expect(fetchParts).not.toHaveBeenCalled()
  })
})

it('sem versões do próximo: o player fecha e o app avisa', async () => {
  gathers[2].mockResolvedValueOnce({ versions: [], failed: [], noKitsu: false })
  const { result } = renderHook(() => useAutoPlay())
  await act(() => result.current.autoPlay(target(2), gathers[1], nextOf))
  await act(async () => result.current.playNext())
  await waitFor(() => expect(result.current.error).toBe('Nenhuma versão encontrada para o episódio 3.'))
  expect(mpv.stop).toHaveBeenCalled()
  expect(result.current.active).toBeNull()
})

it('o filme que toca fica anotado pelo número, com o nome que o player usa', async () => {
  playedFilms.clear()
  const { result } = renderHook(() => useAutoPlay())
  await act(() => result.current.autoPlay({ key: 'movie', title: 'Duna', label: 'o filme', film: 'tt9' }, gathers[0]))
  expect(playedFilms.get('Duna')?.id).toBe('tt9')
})

it('o episódio que começa a tocar vai para "Continuar assistindo", inclusive o próximo', async () => {
  localStorage.clear()
  const show = { id: 99, title: 'Série', cover: 'c.jpg' }
  const { result } = renderHook(() => useAutoPlay(show))
  await act(() => result.current.autoPlay(target(1), gathers[0], nextOf))
  expect(loadWatched(localStorage)['99']).toMatchObject({ episode: '1', resumeKey: 'Série — Ep 1', title: 'Série' })
  act(() => result.current.playNext())
  await waitFor(() => expect(loadWatched(localStorage)['99']?.episode).toBe('2'))
})

it('sem título (filme) não grava nada', async () => {
  localStorage.clear()
  const { result } = renderHook(() => useAutoPlay())
  await act(() => result.current.autoPlay(target(1), gathers[0], nextOf))
  expect(loadWatched(localStorage)).toEqual({})
})

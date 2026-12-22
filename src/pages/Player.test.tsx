import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DesktopBridge, PlayerSession, SkipInfo } from '../lib/desktop'
import { INITIAL_STATE } from '../lib/playerState'
import type { PlayerState } from '../lib/playerState'
import { isFinished, resumePosition } from '../lib/resume'

vi.mock('../lib/helper', () => ({ torrentInfo: vi.fn(() => new Promise(() => {})) }))

import Player from './Player'

let pushState: (s: PlayerState) => void = () => {}
let pushSession: (s: PlayerSession) => void = () => {}
let pushParts: (p: SkipInfo) => void = () => {}
let player: DesktopBridge['player']

beforeEach(() => {
  localStorage.clear()
  player = {
    session: vi.fn(async () => ({
      session: { title: 'Duna', resumeKey: 'Duna' },
      state: INITIAL_STATE,
      window: { fullscreen: false, maximized: false },
    })),
    command: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    next: vi.fn(async () => {}),
    window: vi.fn(async () => {}),
    onSession: vi.fn((cb) => {
      pushSession = cb
      return () => {}
    }),
    onState: vi.fn((cb) => {
      pushState = cb
      return () => {}
    }),
    onParts: vi.fn((cb) => {
      pushParts = cb
      return () => {}
    }),
    onEvent: vi.fn(() => () => {}),
    onWindow: vi.fn(() => () => {}),
  }
  window.aniradar = { desktop: true, helperUrl: 'http://h', mpv: {} as DesktopBridge['mpv'], player }
})
afterEach(() => {
  delete window.aniradar
})

it('mostra o vídeo aberto, manda comandos e guarda a posição ao fechar', async () => {
  render(<Player />)
  expect(await screen.findByRole('heading', { name: 'Duna' })).toBeInTheDocument()
  expect(document.documentElement).toHaveClass('player-page')

  act(() => pushState({ ...INITIAL_STATE, started: true, time: 754, duration: 9300 }))
  await userEvent.click(screen.getByRole('button', { name: 'Pausar' }))
  expect(player.command).toHaveBeenCalledWith({ type: 'toggle-pause' })

  await userEvent.click(screen.getByRole('button', { name: 'Fechar o player' }))
  expect(player.close).toHaveBeenCalled()
  expect(resumePosition('Duna')).toBe(754)
})

it('ir para o próximo no meio guarda a posição; quase no fim, conta como visto', async () => {
  vi.mocked(player.session).mockResolvedValue({
    session: { title: 'Ep 1', resumeKey: 'Ep 1', next: 'Ep 2' },
    state: { ...INITIAL_STATE, started: true, time: 120, duration: 1440 },
    window: { fullscreen: false, maximized: false },
  })
  render(<Player />)
  await userEvent.click(await screen.findByRole('button', { name: /Próximo episódio/ }))
  expect(resumePosition('Ep 1')).toBe(120)
  expect(isFinished('Ep 1')).toBe(false)
  act(() => pushState({ ...INITIAL_STATE, started: true, time: 1310, duration: 1440 }))
  await userEvent.click(screen.getByRole('button', { name: /Próximo episódio/ }))
  expect(isFinished('Ep 1')).toBe(true)
  expect(player.next).toHaveBeenCalledTimes(2)
  // o vídeo sai da tela: a última gravação não desfaz o visto
  act(() => pushSession({ title: 'Ep 2', resumeKey: 'Ep 2' }))
  expect(isFinished('Ep 1')).toBe(true)
})

it('mudar a legenda no player vale na hora e fica guardado, sem apagar o resto', async () => {
  localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ ptDub: true }))
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  act(() => pushState({ ...INITIAL_STATE, started: true, tracks: [{ id: 1, type: 'sub', selected: true, external: false }] }))
  await userEvent.click(screen.getByRole('button', { name: 'Áudio e legendas' }))
  await userEvent.click(screen.getByRole('button', { name: 'Grande' }))
  expect(player.command).toHaveBeenCalledWith({ type: 'sub-style', style: { size: 'large' } })
  expect(JSON.parse(localStorage.getItem('aniradar:prefs:v1')!)).toEqual({ ptDub: true, sub: { size: 'large' } })
  expect(screen.getByRole('button', { name: 'Grande' })).toHaveAttribute('aria-pressed', 'true')
})

it('trechos: usa os do vídeo aberto, ignora os de outro título, e o capítulo do arquivo vence', async () => {
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  const at = (over: Partial<PlayerState>) => act(() => pushState({ ...INITIAL_STATE, started: true, time: 30, duration: 1400, ...over }))
  at({})
  const parts = [{ kind: 'intro' as const, start: 10, end: 100, length: 1400 }]
  act(() => pushParts({ title: 'Outro', parts, auto: false }))
  expect(screen.queryByRole('button', { name: 'Pular abertura' })).toBeNull()
  act(() => pushParts({ title: 'Duna', parts, auto: false }))
  await userEvent.click(screen.getByRole('button', { name: 'Pular abertura' }))
  expect(player.command).toHaveBeenLastCalledWith({ type: 'seek', to: 100 })
  at({ chapters: [{ title: 'OP', time: 20 }, { title: 'A', time: 110 }] })
  await userEvent.click(screen.getByRole('button', { name: 'Pular abertura' }))
  expect(player.command).toHaveBeenLastCalledWith({ type: 'seek', to: 110 })
})

it('trechos que chegaram antes de a tela abrir', async () => {
  vi.mocked(player.session).mockResolvedValue({
    session: { title: 'Duna' },
    state: { ...INITIAL_STATE, started: true, time: 30, duration: 1400 },
    window: { fullscreen: false, maximized: false },
    parts: { title: 'Duna', parts: [{ kind: 'recap', start: 10, end: 100, length: 1400 }], auto: false },
  })
  render(<Player />)
  expect(await screen.findByRole('button', { name: 'Pular recapitulação' })).toBeInTheDocument()
})

it('outra versão começa do zero na tela', async () => {
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  act(() => pushState({ ...INITIAL_STATE, started: true, time: 100 }))
  act(() => pushSession({ title: 'Duna (outra versão)' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Duna (outra versão)' })).toBeInTheDocument())
  expect(screen.getByRole('status')).toHaveTextContent('Abrindo o vídeo…')
})

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DesktopBridge, PlayerSession, SkipInfo } from '../lib/desktop'
import type { PartyState } from '../lib/party'
import { INITIAL_STATE } from '../lib/playerState'
import type { PlayerState } from '../lib/playerState'
import { isFinished, resumePosition } from '../lib/resume'

vi.mock('../lib/helper', () => ({ torrentInfo: vi.fn(() => new Promise(() => {})) }))

import Player from './Player'

let pushState: (s: PlayerState) => void = () => {}
let pushSession: (s: PlayerSession) => void = () => {}
let pushParts: (p: SkipInfo) => void = () => {}
let pushEvent: Parameters<DesktopBridge['player']['onEvent']>[0] = () => {}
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
    onEvent: vi.fn((cb) => {
      pushEvent = cb
      return () => {}
    }),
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

it('a imagem escolhida vale já, e fica guardada para os próximos vídeos', async () => {
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  act(() => pushState({ ...INITIAL_STATE, started: true, time: 5, duration: 9300, bars: true }))
  await userEvent.click(screen.getByRole('button', { name: 'Imagem inteira. Trocar' }))
  expect(player.command).toHaveBeenCalledWith({ type: 'fit', value: 'wide' })
  expect(localStorage.getItem('aniradar:imagem:v1')).toBe('wide')
  expect(screen.getByRole('button', { name: 'Imagem ampliada. Trocar' })).toBeInTheDocument()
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

it('vídeo que parou de chegar no meio não conta como visto: guarda onde parou e pede o mesmo vídeo de novo', async () => {
  vi.mocked(player.session).mockResolvedValue({
    session: { title: 'Ep 1', resumeKey: 'Ep 1', next: 'Ep 2' },
    state: { ...INITIAL_STATE, started: true, paused: true, ended: true, time: 600, duration: 1440 },
    window: { fullscreen: false, maximized: false },
  })
  const { unmount } = render(<Player />)
  await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
  expect(player.command).toHaveBeenCalledWith({ type: 'retry' })
  // ir para o próximo dali também não marca este como visto
  await userEvent.click(screen.getByRole('button', { name: /Próximo episódio/ }))
  expect(isFinished('Ep 1')).toBe(false)
  unmount()
  expect(isFinished('Ep 1')).toBe(false)
  expect(resumePosition('Ep 1')).toBe(600)
})

it('vídeo que foi até o fim conta como visto', async () => {
  vi.mocked(player.session).mockResolvedValue({
    session: { title: 'Ep 1', resumeKey: 'Ep 1' },
    state: { ...INITIAL_STATE, started: true, paused: true, ended: true, time: 1439.5, duration: 1440 },
    window: { fullscreen: false, maximized: false },
  })
  const { unmount } = render(<Player />)
  await screen.findByText('Fim')
  unmount()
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

it('"Continuando de": avisa de novo na versão seguinte que continua do mesmo ponto, mas não quando o mpv é reaberto no meio', async () => {
  const resumed = { title: 'Duna', resumeKey: 'Duna', start: 754 }
  vi.mocked(player.session).mockResolvedValue({ session: resumed, state: INITIAL_STATE, window: { fullscreen: false, maximized: false } })
  const started = (time: number) => act(() => pushState({ ...INITIAL_STATE, started: true, time, duration: 9300 }))
  // o relógio de mentira ainda anda sozinho, para a tela terminar de abrir
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    render(<Player />)
    await screen.findByRole('heading', { name: 'Duna' })
    started(754)
    expect(screen.getByText(/Continuando de 12:34/)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(9100))
    expect(screen.queryByText(/Continuando de/)).toBeNull()

    // troca automática de versão: a mesma sessão de novo, no mesmo ponto
    act(() => pushSession({ ...resumed }))
    expect(screen.queryByText(/Continuando de/)).toBeNull()
    started(754)
    expect(screen.getByText(/Continuando de 12:34/)).toBeInTheDocument()

    // o mpv travou ou caiu e foi reaberto aos 20:00: já não é "continuando de 12:34"
    act(() => pushState({ ...INITIAL_STATE, time: 1200, duration: 9300 }))
    started(1200)
    expect(screen.queryByText(/Continuando de/)).toBeNull()

    // outro vídeo aberto depois volta a avisar
    act(() => pushSession({ title: 'Duna 2', resumeKey: 'Duna 2', start: 300 }))
    started(300)
    expect(screen.getByText(/Continuando de 5:00/)).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

it('o mpv fechou sozinho e não voltou: o erro aparece na janela do player, que é a que a pessoa está vendo', async () => {
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  act(() => pushState({ ...INITIAL_STATE, started: true, time: 754, duration: 9300 }))
  act(() => pushEvent({ type: 'error', message: 'O player fechou sozinho duas vezes seguidas. Feche e tente outra versão.' }))
  expect(screen.getByRole('alert')).toHaveTextContent('O player fechou sozinho duas vezes seguidas.')
  await userEvent.click(screen.getByRole('button', { name: 'Voltar' }))
  expect(player.close).toHaveBeenCalled()
  // a posição fica guardada para continuar depois
  expect(resumePosition('Duna')).toBe(754)
})

it('outra versão começa do zero na tela', async () => {
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  act(() => pushState({ ...INITIAL_STATE, started: true, time: 100 }))
  act(() => pushSession({ title: 'Duna (outra versão)' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Duna (outra versão)' })).toBeInTheDocument())
  expect(screen.getByRole('status')).toHaveTextContent('Abrindo o vídeo…')
})

it('"Assistir com amigos" só aparece ligado em Minha conta, e fala com a sala do app', async () => {
  let push: (s: PartyState) => void = () => {}
  const party = {
    state: vi.fn(async () => ({ status: 'off' as const, viewers: 0, video: 'none' as const })),
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    fixed: vi.fn(async () => {}),
    answer: vi.fn(async () => {}),
    copy: vi.fn(async () => {}),
    onState: vi.fn((cb: (s: PartyState) => void) => ((push = cb), () => {})),
  }
  window.aniradar!.party = party
  const { unmount } = render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  expect(screen.queryByRole('button', { name: 'Assistir com amigos' })).toBeNull()
  unmount()

  localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ discord: true }))
  render(<Player />)
  await userEvent.click(await screen.findByRole('button', { name: 'Assistir com amigos' }))
  await userEvent.click(screen.getByRole('button', { name: 'Abrir a sala' }))
  expect(party.start).toHaveBeenCalled()
  // o pedido aparece por cima do vídeo, com ou sem o painel aberto
  act(() => push({ status: 'on', viewers: 0, video: 'ready', asking: [4827, 1234] }))
  expect(screen.getByRole('group', { name: 'Pedido para entrar' })).toHaveTextContent('4827')
  await userEvent.click(screen.getByRole('button', { name: 'Deixar entrar' }))
  expect(party.answer).toHaveBeenLastCalledWith(4827, true)
  act(() => push({ status: 'on', viewers: 0, video: 'ready', asking: [1234] }))
  await userEvent.click(screen.getByRole('button', { name: 'Recusar' }))
  expect(party.answer).toHaveBeenLastCalledWith(1234, false)
  act(() => push({ status: 'on', viewers: 0, video: 'ready' }))
  expect(screen.queryByRole('group', { name: 'Pedido para entrar' })).toBeNull()
  // um menu por vez
  await userEvent.click(screen.getByRole('button', { name: 'Áudio e legendas' }))
  expect(screen.queryByRole('dialog', { name: 'Assistir com amigos' })).toBeNull()
})

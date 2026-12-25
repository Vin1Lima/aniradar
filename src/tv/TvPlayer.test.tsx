// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PlayerSession } from '../lib/desktop'
import { INITIAL_STATE } from '../lib/playerState'
import type { MpvTrack, PlayerState } from '../lib/playerState'
import { isFinished, resumePosition } from '../lib/resume'
import { createAvPlay } from './avplay'
import { createTvBridge } from './bridge'
import type { TvScreen, TvStore } from './bridge'
import { fakeAvPlay } from './fakeAvPlay'
import { createFocus } from './focus'
import { createKeys } from './keys'
import type { Key } from './keys'
import { createTvPlayer } from './player'
import type { TvView } from './player'
import TvPlayer from './TvPlayer'
import { TvContext } from './tv'

let screenNow: TvScreen
let viewNow: TvView
let watchers: (() => void)[]
const command = vi.fn()
const leave = vi.fn()
const next = vi.fn()
const awake = vi.fn()
let stop: () => void

const CODE: Partial<Record<Key, number>> = { left: 37, up: 38, right: 39, down: 40, ok: 13, back: 10009, playpause: 10252, stop: 413, next: 10233 }
const press = (key: Key) =>
  act(() => {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'keyCode', { value: CODE[key] })
    ;(document.activeElement ?? document.body).dispatchEvent(e)
  })
const update = (state: Partial<PlayerState>, more: Partial<TvView> = {}) =>
  act(() => {
    viewNow = { ...viewNow, ...more, state: { ...viewNow.state, ...state } }
    watchers.forEach((w) => w())
  })

function open(session: Partial<PlayerSession> = {}, state: Partial<PlayerState> = {}, skip: TvScreen['skip'] = null) {
  screenNow = { session: { title: 'Ep 1', resumeKey: 'Ep 1', ...session }, error: null, skip }
  viewNow = { state: { ...INITIAL_STATE, started: true, duration: 1400, time: 300, ...state }, lines: { top: [], bottom: [] } }
  watchers = []
  const sub = (cb: () => void) => {
    watchers.push(cb)
    return () => void (watchers = watchers.filter((w) => w !== cb))
  }
  // sair do player fecha a tela, como na ponte de verdade
  leave.mockImplementation(() => {
    screenNow = { session: null, error: null, skip: null }
    watchers.forEach((w) => w())
  })
  const store: TvStore = { get: () => screenNow, view: () => viewNow, subscribe: sub, subscribeView: sub, command, leave, next, hide: vi.fn(), show: vi.fn() }
  const keys = createKeys()
  stop = keys.listen()
  // no jsdom ninguém tem tamanho: cada botão fica numa coluna, na ordem da tela
  const boxes = (el: Element) => {
    const i = Array.prototype.indexOf.call(document.querySelectorAll('*'), el)
    return { left: 100, top: i * 50, right: 400, bottom: i * 50 + 40, width: 300, height: 40 }
  }
  const focus = createFocus({ rect: boxes, size: () => ({ width: 1920, height: 100_000 }) })
  keys.push((key) => {
    if (key === 'ok') focus.press()
    else if (key === 'up' || key === 'down' || key === 'left' || key === 'right') focus.move(key)
    else return false
    return true
  })
  return render(
    <TvContext.Provider value={{ store, keys, focus, awake, exit: vi.fn() }}>
      <TvPlayer />
    </TvContext.Provider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  vi.clearAllMocks()
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }))
})
afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (document as { hidden?: boolean }).hidden
})
const hide = () => act(() => void vi.advanceTimersByTime(6000))

it('os controles somem depois de 5 segundos, e continuam em pausa', () => {
  open()
  expect(screen.getByText('Ep 1')).toBeVisible()
  hide()
  expect(document.querySelector('.tvp-controls-on')).toBeNull()
  press('down')
  update({ paused: true })
  hide()
  expect(document.querySelector('.tvp-controls-on')).not.toBeNull()
})

it('com os controles escondidos: setas pulam 10 s, OK pausa', () => {
  open()
  hide()
  press('right')
  expect(command).toHaveBeenLastCalledWith({ type: 'seek-by', by: 10 })
  press('left')
  expect(command).toHaveBeenLastCalledWith({ type: 'seek-by', by: -10 })
  hide()
  press('ok')
  expect(command).toHaveBeenLastCalledWith({ type: 'toggle-pause' })
})

const EXIT_HINT = 'Aperte Voltar de novo para sair'

it('tocando, o primeiro Voltar só avisa e mostra os controles; o segundo sai', () => {
  open()
  hide()
  press('back')
  expect(leave).not.toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent(EXIT_HINT)
  expect(document.querySelector('.tvp-controls-on')).not.toBeNull()
  press('back')
  expect(leave).toHaveBeenCalledTimes(1)
})

it('o aviso de sair vale 3 segundos; outra tecla, ou a tecla segurada, não confirma', () => {
  open()
  press('back')
  act(() => void vi.advanceTimersByTime(3100))
  expect(screen.queryByText(EXIT_HINT)).toBeNull()
  // passou o tempo: este Voltar é o primeiro de novo
  press('back')
  expect(screen.getByText(EXIT_HINT)).toBeInTheDocument()
  press('playpause')
  expect(screen.queryByText(EXIT_HINT)).toBeNull()
  press('back')
  expect(leave).not.toHaveBeenCalled()
  // segurar a tecla repete o aviso dela: não vale como segundo toque
  act(() => {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, repeat: true })
    Object.defineProperty(e, 'keyCode', { value: CODE.back })
    ;(document.activeElement ?? document.body).dispatchEvent(e)
  })
  expect(leave).not.toHaveBeenCalled()
  press('back')
  expect(leave).toHaveBeenCalledTimes(1)
})

it('Voltar sai na hora enquanto o vídeo ainda abre e no cartão de erro; a tecla Parar, sempre', () => {
  const { unmount } = open({}, { started: false })
  press('back')
  expect(leave).toHaveBeenCalledTimes(1)
  unmount()
  stop()
  open()
  act(() => {
    screenNow = { ...screenNow, error: 'Não tocou' }
    watchers.forEach((w) => w())
  })
  press('back')
  expect(leave).toHaveBeenCalledTimes(2)
  stop()
  open()
  press('stop')
  expect(leave).toHaveBeenCalledTimes(3)
})

it('teclas de mídia do controle', () => {
  open({ next: 'Ep 2' })
  press('playpause')
  expect(command).toHaveBeenLastCalledWith({ type: 'toggle-pause' })
  press('next')
  expect(next).toHaveBeenCalled()
  press('stop')
  expect(leave).toHaveBeenCalled()
})

it('troca áudio e legenda só com o controle; Voltar fecha o menu antes de sair', () => {
  const t = (id: number, type: 'audio' | 'sub', lang: string, selected = false): MpvTrack => ({ id, type, lang, selected, external: false })
  open({}, { tracks: [t(1, 'audio', 'jpn', true), t(2, 'audio', 'por'), t(3, 'sub', 'por', true)] })
  hide()
  press('down')
  press('down')
  expect(document.activeElement).toHaveTextContent('Áudio e legendas')
  press('ok')
  expect(screen.getByRole('dialog', { name: 'Áudio e legendas' })).toBeInTheDocument()
  expect(document.activeElement).toHaveTextContent('Japonês')
  press('down')
  press('ok')
  expect(command).toHaveBeenLastCalledWith({ type: 'track', kind: 'audio', id: 2 })
  press('back')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(leave).not.toHaveBeenCalled()
  // fechar o menu não conta como o primeiro toque para sair
  press('back')
  expect(leave).not.toHaveBeenCalled()
  press('back')
  expect(leave).toHaveBeenCalled()
})

it('na abertura, OK pula; com "pular sozinho", nem precisa', () => {
  const skip = { title: 'Ep 1', auto: false, parts: [{ kind: 'intro' as const, start: 290, end: 380 }] }
  const { unmount } = open({}, {}, skip)
  hide()
  expect(screen.getByText('Pular abertura')).toBeInTheDocument()
  press('ok')
  expect(command).toHaveBeenLastCalledWith({ type: 'seek', to: 380 })
  unmount()
  stop()
  command.mockClear()
  open({}, {}, { ...skip, auto: true, parts: [{ ...skip.parts[0], length: 1400 }] })
  expect(command).toHaveBeenCalledWith({ type: 'seek', to: 380 })
})

it('perto do fim oferece o próximo, e OK marca este como visto e passa', () => {
  open({ next: 'Ep 2' }, { time: 1370 })
  hide()
  expect(screen.getByText('Próximo episódio')).toBeInTheDocument()
  press('ok')
  expect(next).toHaveBeenCalled()
  expect(isFinished('Ep 1')).toBe(true)
})

it('no fim conta e passa sozinho; sem próximo, fecha', () => {
  const { unmount } = open({ next: 'Ep 2' }, { ended: true, time: 1400 })
  act(() => void vi.advanceTimersByTime(11_000))
  expect(next).toHaveBeenCalledTimes(1)
  unmount()
  stop()
  open({}, { ended: true, time: 1400 })
  expect(leave).toHaveBeenCalled()
  expect(isFinished('Ep 1')).toBe(true)
})

it('no fim dá para cancelar o próximo', () => {
  open({ next: 'Ep 2' }, { ended: true, time: 1400 })
  press('back')
  act(() => void vi.advanceTimersByTime(20_000))
  expect(next).not.toHaveBeenCalled()
  expect(leave).toHaveBeenCalled()
})

it('no fim, "Cancelar" para a contagem e o cartão fica na tela, com o foco num botão', () => {
  open({ next: 'Ep 2' }, { ended: true, time: 1400 })
  expect(screen.getByText('Assistir agora')).toHaveFocus()
  press('down')
  expect(document.activeElement).toHaveTextContent('Cancelar')
  press('ok')
  act(() => void vi.advanceTimersByTime(20_000))
  expect(next).not.toHaveBeenCalled()
  expect(leave).not.toHaveBeenCalled()
  expect(screen.getByText('Próximo: Ep 2')).toBeInTheDocument()
  expect(screen.queryByText(/Começa em/)).toBeNull()
  // sem contagem não há o que cancelar: o botão sai e o foco não se perde
  expect(screen.queryByText('Cancelar')).toBeNull()
  expect(screen.getByText('Assistir agora')).toHaveFocus()
  press('ok')
  expect(next).toHaveBeenCalledTimes(1)
})

it('guarda onde parou a cada 5 s e ao sair', () => {
  const { unmount } = open()
  act(() => void vi.advanceTimersByTime(5000))
  expect(resumePosition('Ep 1')).toBe(300)
  update({ time: 456 })
  unmount()
  expect(resumePosition('Ep 1')).toBe(456)
})

it('mostra as falas, e o erro com um botão para voltar', () => {
  open()
  update({}, { lines: { top: ['Tóquio'], bottom: ['Olá,\nmundo'] } })
  expect(document.querySelector('.tvp-subs-bottom')).toHaveTextContent('Olá, mundo')
  expect(document.querySelector('.tvp-subs-top')).toHaveTextContent('Tóquio')
  act(() => {
    screenNow = { ...screenNow, error: 'Não tocou' }
    watchers.forEach((w) => w())
  })
  expect(screen.getByRole('alert')).toHaveTextContent('Não tocou')
  press('ok')
  expect(leave).toHaveBeenCalled()
})

/** O serviço de torrent da TV: responde pelo torrent, diz que ele saiu (404) ou nem responde (desligou). */
let service: 'ok' | 'gone' | 'off'
const withService = () => {
  service = 'ok'
  vi.stubGlobal('fetch', async () => {
    if (service === 'off') throw new TypeError('Failed to fetch')
    const body = service === 'ok' ? { ready: true, numPeers: 3, downloadSpeed: 0, files: [] } : { error: 'Torrent não encontrado.' }
    return { ok: service === 'ok', status: service === 'ok' ? 200 : 404, json: async () => body }
  })
}
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))
const fail = (message: string) =>
  act(() => {
    screenNow = { ...screenNow, error: message }
    watchers.forEach((w) => w())
  })
const away = (hidden: boolean) =>
  act(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
    document.dispatchEvent(new Event('visibilitychange'))
  })
const LOST = 'O download parou enquanto o app estava fora da tela. Abra de novo: ele continua de onde parou.'

it('voltando da tecla Home sem o torrent: o aviso que explica ganha do erro do player, sem esperar', async () => {
  withService()
  open({ infoHash: 'abc' })
  await settle()
  away(true)
  service = 'gone'
  away(false)
  fail('O vídeo parou de chegar.')
  await settle()
  expect(screen.getByRole('alert')).toHaveTextContent(LOST)
  expect(screen.getByRole('alert')).not.toHaveTextContent('O vídeo parou de chegar.')
  press('ok')
  expect(leave).toHaveBeenCalled()
})

it('voltando depois de o serviço inteiro se desligar, o aviso é o mesmo; sem ter saído da tela, vale o erro do player', async () => {
  withService()
  const { unmount } = open({ infoHash: 'abc' })
  await settle()
  away(true)
  service = 'off'
  away(false)
  fail('A TV não conseguiu tocar este vídeo.')
  await settle()
  expect(screen.getByRole('alert')).toHaveTextContent(LOST)
  unmount()
  stop()

  service = 'ok'
  open({ infoHash: 'abc' })
  await settle()
  service = 'off'
  fail('A TV não conseguiu tocar este vídeo.')
  await settle()
  act(() => void vi.advanceTimersByTime(2500))
  await settle()
  expect(screen.getByRole('alert')).toHaveTextContent('A TV não conseguiu tocar este vídeo.')
  expect(screen.getByRole('alert')).not.toHaveTextContent(LOST)
})

it('o serviço sem responder com o vídeo tocando não é motivo de aviso', async () => {
  withService()
  open({ infoHash: 'abc' })
  await settle()
  away(true)
  away(false)
  service = 'off'
  act(() => void vi.advanceTimersByTime(2500))
  await settle()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('de ponta a ponta: Home, o serviço solta o torrent e a TV recusa retomar o vídeo; aparece o aviso que explica', async () => {
  let torrent: 'ok' | 'gone' = 'ok'
  vi.stubGlobal('fetch', async (url: string) => {
    const ok = String(url).includes('/torrents/') && torrent === 'ok'
    const body = ok ? { ready: true, numPeers: 3, downloadSpeed: 0, files: [] } : { error: 'Torrent não encontrado.' }
    return { ok, status: ok ? 200 : 404, json: async () => body }
  })
  const set = fakeAvPlay()
  set.api.restore = () => {
    throw new Error('PLAYER_ERROR_INVALID_STATE')
  }
  const { bridge, store } = createTvBridge(
    (events) => createTvPlayer(createAvPlay(set.api), events),
    { wake: async () => true, supported: () => true, problem: () => null },
    'http://127.0.0.1:8787',
  )
  const keys = createKeys()
  stop = keys.listen()
  render(
    <TvContext.Provider value={{ store, keys, focus: createFocus(), awake, exit: vi.fn() }}>
      <TvPlayer />
    </TvContext.Provider>,
  )
  await act(async () => {
    await bridge.mpv.prepare({ title: 'Ep 1', resumeKey: 'Ep 1', infoHash: 'abc' })
    await bridge.mpv.play({ url: 'http://127.0.0.1:8787/stream/abc/0', title: 'Ep 1', infoHash: 'abc', resumeKey: 'Ep 1' })
    set.fake.prepared()
    set.fake.tick(120_000)
  })
  await settle()
  expect(screen.queryByRole('alert')).toBeNull()
  away(true)
  torrent = 'gone'
  away(false)
  expect(screen.getByRole('alert')).toHaveTextContent('A TV não conseguiu tocar este vídeo.')
  await settle()
  expect(screen.getByRole('alert')).toHaveTextContent(LOST)
  expect(resumePosition('Ep 1')).toBe(120)
})

it('a tela da TV não apaga com o vídeo tocando, e pode apagar em pausa', () => {
  open()
  expect(awake).toHaveBeenLastCalledWith(true)
  update({ paused: true })
  expect(awake).toHaveBeenLastCalledWith(false)
})

it('o aviso de abertura pulada some sozinho', () => {
  open({}, {}, { title: 'Ep 1', auto: true, parts: [{ kind: 'intro', start: 290, end: 380, length: 1400 }] })
  expect(screen.getByText('Abertura pulada')).toBeInTheDocument()
  update({ time: 381 })
  expect(screen.getByText('Abertura pulada')).toBeInTheDocument()
  act(() => void vi.advanceTimersByTime(7000))
  expect(screen.queryByText('Abertura pulada')).toBeNull()
})

it('separa o nome do episódio e diz a que horas acaba', () => {
  vi.setSystemTime(new Date(2026, 11, 24, 19, 55))
  open({ title: 'One Piece — O começo — Ep 4', detail: 'Torrentio' }, { duration: 1400, time: 800 })
  press('down')
  expect(screen.getByRole('heading', { name: 'One Piece — O começo' })).toBeInTheDocument()
  expect(screen.getByText('Ep 4')).toBeInTheDocument()
  expect(screen.getByText('Termina às 20:05')).toBeInTheDocument()
  update({ paused: true })
  expect(screen.getByText('Pausado')).toBeInTheDocument()
  expect(screen.queryByText(/Termina às/)).toBeNull()
})

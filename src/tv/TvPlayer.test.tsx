// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PlayerSession } from '../lib/desktop'
import { INITIAL_STATE } from '../lib/playerState'
import type { MpvTrack, PlayerState } from '../lib/playerState'
import { isFinished, resumePosition } from '../lib/resume'
import type { TvScreen, TvStore } from './bridge'
import { createFocus } from './focus'
import { createKeys } from './keys'
import type { Key } from './keys'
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

it('com os controles escondidos: setas pulam 10 s, OK pausa, Voltar sai', () => {
  open()
  hide()
  press('right')
  expect(command).toHaveBeenLastCalledWith({ type: 'seek-by', by: 10 })
  press('left')
  expect(command).toHaveBeenLastCalledWith({ type: 'seek-by', by: -10 })
  hide()
  press('ok')
  expect(command).toHaveBeenLastCalledWith({ type: 'toggle-pause' })
  press('back')
  expect(leave).toHaveBeenCalledTimes(1)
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

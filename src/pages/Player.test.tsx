import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DesktopBridge, PlayerSession } from '../lib/desktop'
import { INITIAL_STATE } from '../lib/playerState'
import type { PlayerState } from '../lib/playerState'
import { resumePosition } from '../lib/resume'

vi.mock('../lib/helper', () => ({ torrentInfo: vi.fn(() => new Promise(() => {})) }))

import Player from './Player'

let pushState: (s: PlayerState) => void = () => {}
let pushSession: (s: PlayerSession) => void = () => {}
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

it('outra versão começa do zero na tela', async () => {
  render(<Player />)
  await screen.findByRole('heading', { name: 'Duna' })
  act(() => pushState({ ...INITIAL_STATE, started: true, time: 100 }))
  act(() => pushSession({ title: 'Duna (outra versão)' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Duna (outra versão)' })).toBeInTheDocument())
  expect(screen.getByRole('status')).toHaveTextContent('Abrindo o vídeo…')
})

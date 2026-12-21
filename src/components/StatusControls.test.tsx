import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadList, saveList } from '../lib/list'
import { makeMedia } from '../test/fixtures'
import StatusControls from './StatusControls'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('sem entrada, adicionar cria como Planejo assistir', async () => {
  render(<StatusControls media={makeMedia()} />)
  await userEvent.click(screen.getByRole('button', { name: /Adicionar à lista/ }))
  const saved = loadList(localStorage)[1]
  expect(saved.status).toBe('PLANNING')
  expect(saved.progress).toBe(0)
  expect(saved.title).toBe('Frieren')
  expect(saved.totalEpisodes).toBe(12)
  expect(screen.getByLabelText('Status')).toHaveValue('PLANNING')
})

it('no último episódio o + fica desabilitado', () => {
  saveList(localStorage, {
    1: {
      id: 1, title: 'Frieren', cover: 'l.jpg', status: 'COMPLETED',
      progress: 12, score: null, totalEpisodes: 12, updatedAt: 0,
    },
  })
  render(<StatusControls media={makeMedia()} />)
  expect(screen.getByRole('button', { name: 'Próximo episódio' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Episódio anterior' })).toBeEnabled()
})

it('mudar status e remover', async () => {
  saveList(localStorage, {
    1: {
      id: 1, title: 'Frieren', cover: 'l.jpg', status: 'WATCHING',
      progress: 3, score: null, totalEpisodes: 12, updatedAt: 0,
    },
  })
  render(<StatusControls media={makeMedia()} />)
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'PAUSED')
  expect(loadList(localStorage)[1].status).toBe('PAUSED')
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await userEvent.click(screen.getByRole('button', { name: 'Remover da lista' }))
  expect(loadList(localStorage)[1]).toBeUndefined()
})

it('episódio anterior não fica negativo', () => {
  saveList(localStorage, {
    1: {
      id: 1, title: 'Frieren', cover: 'l.jpg', status: 'PLANNING',
      progress: 0, score: null, totalEpisodes: null, updatedAt: 0,
    },
  })
  render(<StatusControls media={makeMedia({ episodes: null })} />)
  expect(screen.getByRole('button', { name: 'Episódio anterior' })).toBeDisabled()
  expect(screen.getByText('Ep 0 de ?')).toBeInTheDocument()
})

it('sem total conhecido o + continua funcionando', async () => {
  saveList(localStorage, {
    1: {
      id: 1, title: 'Frieren', cover: 'l.jpg', status: 'WATCHING',
      progress: 7, score: null, totalEpisodes: null, updatedAt: 0,
    },
  })
  render(<StatusControls media={makeMedia({ episodes: null })} />)
  await userEvent.click(screen.getByRole('button', { name: 'Próximo episódio' }))
  expect(screen.getByText('Ep 8 de ?')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Próximo episódio' })).toBeEnabled()
})

it('marcar Completo preenche os episódios', async () => {
  saveList(localStorage, {
    1: {
      id: 1, title: 'Frieren', cover: 'l.jpg', status: 'WATCHING',
      progress: 3, score: null, totalEpisodes: 12, updatedAt: 0,
    },
  })
  render(<StatusControls media={makeMedia()} />)
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'COMPLETED')
  expect(loadList(localStorage)[1].progress).toBe(12)
})

it('remover pede confirmação', async () => {
  saveList(localStorage, {
    1: {
      id: 1, title: 'Frieren', cover: 'l.jpg', status: 'WATCHING',
      progress: 3, score: null, totalEpisodes: 12, updatedAt: 0,
    },
  })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<StatusControls media={makeMedia()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Remover da lista' }))
  expect(confirm).toHaveBeenCalled()
  expect(loadList(localStorage)[1]).toBeDefined()
})

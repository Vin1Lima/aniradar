import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { loadList, saveList, type ListEntry } from '../lib/list'
import MyList from './MyList'

const e = (over: Partial<ListEntry>): ListEntry => ({
  id: 1,
  title: 'Frieren',
  cover: 'c.jpg',
  status: 'WATCHING',
  progress: 3,
  score: null,
  totalEpisodes: 28,
  updatedAt: 0,
  ...over,
})

beforeEach(() => {
  localStorage.clear()
  saveList(localStorage, {
    1: e({}),
    tt0903747: e({ id: 'tt0903747', kind: 'series', title: 'Breaking Bad', totalEpisodes: 62, updatedAt: 2 }),
    tt1160419: e({ id: 'tt1160419', kind: 'movie', title: 'Duna', progress: 0, totalEpisodes: 1, updatedAt: 1 }),
  })
})

const open = () =>
  render(
    <MemoryRouter>
      <MyList />
    </MemoryRouter>,
  )

it('mostra animes, filmes e séries, cada um com o link certo', () => {
  open()
  expect(screen.getByRole('tab', { name: 'Assistindo (3)' })).toBeInTheDocument()
  expect(screen.getByText('Duna').closest('a')).toHaveAttribute('href', '/titulo/movie/tt1160419')
  expect(screen.getByText('Breaking Bad').closest('a')).toHaveAttribute('href', '/titulo/series/tt0903747')
  expect(screen.getByText('Frieren').closest('a')).toHaveAttribute('href', '/anime/1')
})

it('filtra por tipo', async () => {
  open()
  await userEvent.click(screen.getByRole('button', { name: 'Filmes' }))
  expect(screen.getByRole('tab', { name: 'Assistindo (1)' })).toBeInTheDocument()
  expect(screen.queryByText('Frieren')).toBeNull()
  expect(screen.getByText('Duna')).toBeInTheDocument()
})

it('filme ganha "Visto" no lugar do +1', async () => {
  open()
  const card = screen.getByText('Duna').closest('.card') as HTMLElement
  await userEvent.click(within(card).getByRole('button', { name: 'Marcar Duna como visto' }))
  expect(loadList(localStorage).tt1160419.status).toBe('COMPLETED')
})

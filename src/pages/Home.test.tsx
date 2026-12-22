import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearCache } from '../api/anilist'
import { saveList, type ListEntry } from '../lib/list'
import { saveResume } from '../lib/resume'
import { loadWatched, recordWatched } from '../lib/watched'
import Home from './Home'

beforeEach(() => {
  localStorage.clear()
  clearCache()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.unstubAllGlobals())

const open = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  )

const entry = (over: Partial<ListEntry>): ListEntry => ({
  id: 7,
  title: 'One Piece',
  cover: 'op.jpg',
  status: 'WATCHING',
  progress: 3,
  score: null,
  totalEpisodes: null,
  updatedAt: 0,
  ...over,
})

const row = () => {
  const heading = screen.getByText('Continuar assistindo')
  return heading.closest('section') ?? (heading.parentElement!.parentElement as HTMLElement)
}

it('mostra o último episódio assistido de cada série, com quanto falta', () => {
  recordWatched({ id: 154587, title: 'Frieren', cover: 'f.jpg' }, '5', 'Frieren — Ep 5', localStorage, 2000)
  recordWatched({ id: 'tt5753856', kind: 'series', title: 'Dark', cover: 'd.jpg' }, '2:3', 'Dark — T2E3', localStorage, 1000)
  saveResume('Frieren — Ep 5', 700, 1440)
  open()
  const cards = within(row()).getAllByRole('link')
  expect(cards.map((c) => c.getAttribute('href'))).toEqual(['/anime/154587?ep=5', '/titulo/series/tt5753856?ep=2%3A3'])
  expect(within(row()).getByText('Ep 5 · faltam 12 min')).toBeInTheDocument()
  expect(within(row()).getByText('T2 · Ep 3')).toBeInTheDocument()
})

it('o × tira a série da linha', async () => {
  recordWatched({ id: 154587, title: 'Frieren', cover: 'f.jpg' }, '5', 'Frieren — Ep 5', localStorage, 2000)
  recordWatched({ id: 1, title: 'Bocchi', cover: 'b.jpg' }, '2', 'Bocchi — Ep 2', localStorage, 1000)
  open()
  await userEvent.click(screen.getByRole('button', { name: 'Tirar Frieren de Continuar assistindo' }))
  expect(screen.queryByText('Frieren')).toBeNull()
  expect(screen.getByText('Bocchi')).toBeInTheDocument()
  expect(loadWatched(localStorage)['154587'].hidden).toBe(true)
})

it('os itens "Assistindo" da Minha lista continuam na linha, depois, sem repetir', () => {
  saveList(localStorage, { 7: entry({}), 154587: entry({ id: 154587, title: 'Frieren', progress: 4 }) })
  recordWatched({ id: 154587, title: 'Frieren', cover: 'f.jpg' }, '5', 'Frieren — Ep 5', localStorage, 2000)
  open()
  const links = within(row()).getAllByRole('link')
  expect(links.map((c) => c.getAttribute('href'))).toEqual(['/anime/154587?ep=5', '/anime/7'])
  const frieren = screen.getByText('Frieren').closest('.card') as HTMLElement
  expect(within(frieren).getByText('Ep 5')).toBeInTheDocument()
  expect(within(frieren).getByRole('button', { name: 'Marcar próximo episódio de Frieren' })).toBeInTheDocument()
  expect(within(frieren).getByRole('button', { name: 'Tirar Frieren de Continuar assistindo' })).toBeInTheDocument()
  const onePiece = screen.getByText('One Piece').closest('.card') as HTMLElement
  expect(within(onePiece).queryByRole('button', { name: /Tirar/ })).toBeNull()
})

it('sem nada assistido nem na lista, a linha não aparece', () => {
  open()
  expect(screen.queryByText('Continuar assistindo')).toBeNull()
})

it('voltar à página inicial não consulta de novo os próximos episódios', async () => {
  saveList(localStorage, { 7: entry({}) })
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const airing = String(init.body).includes('airingSchedules')
    return new Response(JSON.stringify({ data: { Page: airing ? { airingSchedules: [] } : { media: [] } } }))
  })
  vi.stubGlobal('fetch', fetchMock)
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_010_000)
  try {
    const asked = () => fetchMock.mock.calls.filter(([, init]) => String(init.body).includes('airingSchedules')).length
    const { unmount } = open()
    await waitFor(() => expect(asked()).toBe(1))
    unmount()
    now.mockReturnValue(1_800_000_040_000)
    open()
    await screen.findByText('Continuar assistindo')
    expect(asked()).toBe(1)
  } finally {
    now.mockRestore()
  }
})

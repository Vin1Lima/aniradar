import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TitleSummary } from '../api/cinemeta'

const api = vi.hoisted(() => ({ getCatalog: vi.fn<(type: string, opts: object) => Promise<TitleSummary[]>>() }))
vi.mock('../api/cinemeta', async (orig) => ({ ...(await orig<typeof import('../api/cinemeta')>()), getCatalog: api.getCatalog }))

import { clearKept } from '../lib/keepPages'
import { clearStored, writeStored } from '../lib/stored'
import Titles from './Titles'

const item = (n: number): TitleSummary => ({
  id: `tt${n}`,
  type: 'movie',
  name: `Filme ${n}`,
  poster: `https://img/${n}`,
  year: '2024',
  rating: '7.5',
})

beforeEach(() => {
  api.getCatalog.mockReset()
  clearKept()
  clearStored()
})

it('lista os populares, filtra por gênero e carrega mais', async () => {
  api.getCatalog.mockResolvedValueOnce([item(1), item(2)]).mockResolvedValueOnce([item(3)]).mockResolvedValueOnce([item(4)])
  render(
    <MemoryRouter>
      <Titles type="movie" />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: 'Filmes' })).toBeInTheDocument()
  expect(await screen.findByText('Filme 1')).toBeInTheDocument()
  expect(screen.getByText('Filme 1').closest('a')).toHaveAttribute('href', '/titulo/movie/tt1')
  expect(api.getCatalog).toHaveBeenLastCalledWith('movie', { sort: 'top', genre: undefined, search: undefined, skip: 0 })

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Gênero' }), 'Terror')
  expect(await screen.findByText('Filme 3')).toBeInTheDocument()
  expect(api.getCatalog).toHaveBeenLastCalledWith('movie', { sort: 'top', genre: 'Horror', search: undefined, skip: 0 })

  await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
  expect(await screen.findByText('Filme 4')).toBeInTheDocument()
  expect(api.getCatalog).toHaveBeenLastCalledWith('movie', { sort: 'top', genre: 'Horror', search: undefined, skip: 1 })
})

it('sem resultado diz o que não achou', async () => {
  api.getCatalog.mockResolvedValue([])
  render(
    <MemoryRouter>
      <Titles type="series" />
    </MemoryRouter>,
  )
  expect(await screen.findByText('Nenhuma série encontrada.')).toBeInTheDocument()
})

it('voltar de um filme mostra os que já tinham carregado, sem consultar de novo', async () => {
  api.getCatalog.mockResolvedValueOnce([item(1)]).mockResolvedValueOnce([item(2)])
  vi.stubGlobal('scrollTo', vi.fn())
  let go!: (to: number | string) => void
  function Go() {
    const navigate = useNavigate()
    go = (to) => (typeof to === 'number' ? navigate(to) : navigate(to))
    return null
  }
  render(
    <MemoryRouter initialEntries={['/filmes']}>
      <Go />
      <Routes>
        <Route path="/filmes" element={<Titles type="movie" />} />
        <Route path="*" element={<p>outra página</p>} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByText('Filme 1')
  await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
  await screen.findByText('Filme 2')
  act(() => go('/titulo/movie/tt2'))
  act(() => go(-1))
  expect(screen.getByText('Filme 1')).toBeInTheDocument()
  expect(screen.getByText('Filme 2')).toBeInTheDocument()
  expect(api.getCatalog).toHaveBeenCalledTimes(2)
  vi.unstubAllGlobals()
})

it('clicar em Filmes no menu depois de uma busca limpa a busca', async () => {
  api.getCatalog.mockImplementation(async (_t, o) => ((o as { search?: string }).search ? [] : [item(1)]))
  render(
    <MemoryRouter initialEntries={['/filmes']}>
      <Link to="/filmes">menu</Link>
      <Routes>
        <Route path="/filmes" element={<Titles type="movie" />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByText('Filme 1')
  await userEvent.type(screen.getByLabelText('Nome do filme'), 'zzz')
  expect(await screen.findByText('Nenhum filme encontrado.')).toBeInTheDocument()
  await userEvent.click(screen.getByText('menu'))
  expect(await screen.findByText('Filme 1')).toBeInTheDocument()
  expect(screen.getByLabelText('Nome do filme')).toHaveValue('')
})

it('ao abrir, os filmes guardados da última vez já aparecem; os novos entram quando chegam', async () => {
  writeStored('titulos:movie:top:', [item(9)])
  let arrive!: (list: TitleSummary[]) => void
  api.getCatalog.mockImplementation(() => new Promise<TitleSummary[]>((ok) => (arrive = ok)))
  render(
    <MemoryRouter>
      <Titles type="movie" />
    </MemoryRouter>,
  )
  expect(screen.getByText('Filme 9')).toBeInTheDocument()
  await act(async () => arrive([item(1)]))
  expect(await screen.findByText('Filme 1')).toBeInTheDocument()
  expect(screen.queryByText('Filme 9')).toBeNull()
})

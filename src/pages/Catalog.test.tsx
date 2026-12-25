import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeMedia } from '../test/fixtures'
import type { BrowseFilters, BrowsePage } from '../api/anilist'

const browse = vi.hoisted(() => vi.fn<(f: BrowseFilters, page: number) => Promise<BrowsePage>>())

vi.mock('../api/anilist', async (orig) => ({
  ...(await orig<typeof import('../api/anilist')>()),
  browseAnime: browse,
}))

import App from '../App'
import { clearKept } from '../lib/keepPages'
import { clearStored, writeStored } from '../lib/stored'
import Catalog from './Catalog'

let location = ''
function Where() {
  const l = useLocation()
  location = l.pathname + l.search
  return null
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <Routes>
        <Route path="/catalogo" element={<Catalog />} />
      </Routes>
    </MemoryRouter>,
  )
}

const anime = (id: number, name: string) =>
  makeMedia({ id, title: { english: name, romaji: name, native: null }, seasonYear: 2020 + (id % 5) })

beforeEach(() => {
  browse.mockReset()
  clearKept()
  clearStored()
})

it('mostra os resultados, o total e carrega mais páginas', async () => {
  browse.mockImplementation(async (_f, page) =>
    page === 1
      ? { media: [anime(1, 'Frieren'), anime(2, 'Bocchi')], hasNextPage: true, total: 4210 }
      : { media: [anime(2, 'Bocchi'), anime(3, 'Mob')], hasNextPage: false, total: 4210 },
  )
  renderAt('/catalogo')
  expect(await screen.findByText('Frieren')).toBeInTheDocument()
  expect(screen.getByText('4.210 animes')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
  expect(await screen.findByText('Mob')).toBeInTheDocument()
  expect(screen.getAllByText('Bocchi')).toHaveLength(1)
  expect(browse).toHaveBeenLastCalledWith(expect.anything(), 2)
  expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull()
})

it('total no limite do AniList vira "Mais de 5.000"', async () => {
  browse.mockResolvedValue({ media: [anime(1, 'Frieren')], hasNextPage: true, total: 5000 })
  renderAt('/catalogo')
  expect(await screen.findByText('Mais de 5.000 animes')).toBeInTheDocument()
})

it('trocar o filtro volta para a página 1 e grava na URL', async () => {
  browse.mockImplementation(async (f, page) => ({
    media: [anime(page * 10 + (f.genre ? 1 : 0), f.genre ? `Drama ${page}` : `Geral ${page}`)],
    hasNextPage: true,
    total: 100,
  }))
  renderAt('/catalogo')
  await screen.findByText('Geral 1')
  await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
  await screen.findByText('Geral 2')
  await userEvent.selectOptions(screen.getByLabelText('Gênero'), 'Drama')
  expect(await screen.findByText('Drama 1')).toBeInTheDocument()
  expect(screen.queryByText('Geral 2')).toBeNull()
  expect(browse).toHaveBeenLastCalledWith(expect.objectContaining({ genre: 'Drama' }), 1)
  expect(location).toBe('/catalogo?genero=Drama')
})

it('lê os filtros da URL', async () => {
  browse.mockResolvedValue({ media: [], hasNextPage: false, total: 0 })
  renderAt('/catalogo?q=frieren&formato=MOVIE&situacao=FINISHED&ordem=SCORE_DESC&ano=2023')
  expect(screen.getByLabelText('Nome do anime')).toHaveValue('frieren')
  await waitFor(() =>
    expect(browse).toHaveBeenCalledWith(
      { search: 'frieren', genre: undefined, year: 2023, format: 'MOVIE', status: 'FINISHED', sort: 'SCORE_DESC' },
      1,
    ),
  )
  expect(await screen.findByText('Nenhum anime encontrado.')).toBeInTheDocument()
})

it('ignora a resposta atrasada de um filtro antigo', async () => {
  let releaseOld: (v: BrowsePage) => void = () => {}
  browse.mockImplementation((f) =>
    f.format === 'TV'
      ? Promise.resolve({ media: [anime(5, 'Novo')], hasNextPage: false, total: 1 })
      : new Promise((resolve) => (releaseOld = resolve)),
  )
  renderAt('/catalogo')
  await userEvent.selectOptions(screen.getByLabelText('Formato'), 'TV')
  expect(await screen.findByText('Novo')).toBeInTheDocument()
  releaseOld({ media: [anime(6, 'Velho')], hasNextPage: false, total: 1 })
  await new Promise((r) => setTimeout(r, 20))
  expect(screen.queryByText('Velho')).toBeNull()
})

it('mostra erro com tentar de novo', async () => {
  browse.mockRejectedValueOnce(new Error('x'))
  browse.mockResolvedValue({ media: [anime(1, 'Frieren')], hasNextPage: false, total: 1 })
  renderAt('/catalogo')
  await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByText('Frieren')).toBeInTheDocument()
})

it('/buscar leva ao catálogo', async () => {
  browse.mockResolvedValue({ media: [], hasNextPage: false, total: 0 })
  window.location.hash = '#/buscar'
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Animes' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/catalogo')
  window.location.hash = ''
})

describe('voltar de um anime', () => {
  let go: (to: string | number) => void
  function Go() {
    const navigate = useNavigate()
    go = (to) => (typeof to === 'number' ? navigate(to) : navigate(to))
    return null
  }
  const open = () =>
    render(
      <MemoryRouter initialEntries={['/catalogo?genero=Drama']}>
        <Go />
        <Routes>
          <Route path="/catalogo" element={<Catalog />} />
          <Route path="/anime/:id" element={<p>Página do anime</p>} />
        </Routes>
      </MemoryRouter>,
    )
  const scrollTo = vi.fn()
  beforeEach(() => {
    scrollTo.mockReset()
    vi.stubGlobal('scrollTo', scrollTo)
    browse.mockImplementation(async (_f, page) => ({ media: [anime(page, `Pág ${page}`)], hasNextPage: true, total: 90 }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  })

  const twoPagesThenAnime = async () => {
    open()
    await screen.findByText('Pág 1')
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    await screen.findByText('Pág 2')
    Object.defineProperty(window, 'scrollY', { value: 1800, configurable: true })
    act(() => go('/anime/2'))
    expect(screen.getByText('Página do anime')).toBeInTheDocument()
  }

  it('mostra as páginas já carregadas, na mesma altura, sem consultar de novo', async () => {
    await twoPagesThenAnime()
    act(() => go(-1))
    expect(screen.getByText('Pág 1')).toBeInTheDocument()
    expect(screen.getByText('Pág 2')).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 1800)
    expect(browse).toHaveBeenCalledTimes(2)
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    expect(await screen.findByText('Pág 3')).toBeInTheDocument()
  })

  it('pelo menu, ou com outro filtro, começa do início', async () => {
    await twoPagesThenAnime()
    act(() => go('/catalogo?genero=Drama'))
    expect(await screen.findByText('Pág 1')).toBeInTheDocument()
    expect(screen.queryByText('Pág 2')).toBeNull()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

it('abrir outra página pelo menu começa do topo', async () => {
  browse.mockResolvedValue({ media: [anime(1, 'Frieren')], hasNextPage: false, total: 1 })
  const scrollTo = vi.fn()
  vi.stubGlobal('scrollTo', scrollTo)
  window.location.hash = '#/lista'
  try {
    render(<App />)
    await screen.findByRole('heading', { name: 'Minha lista' })
    scrollTo.mockClear()
    await userEvent.click(screen.getByRole('link', { name: 'Animes' }))
    expect(await screen.findByText('Frieren')).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  } finally {
    vi.unstubAllGlobals()
    window.location.hash = ''
  }
})

it('clicar em Animes no menu depois de uma busca limpa a busca e mostra tudo', async () => {
  browse.mockImplementation(async (f) => ({
    media: f.search ? [] : [anime(1, 'Frieren')],
    hasNextPage: false,
    total: f.search ? 0 : 1,
  }))
  render(
    <MemoryRouter initialEntries={['/catalogo']}>
      <Where />
      <Link to="/catalogo">menu</Link>
      <Routes>
        <Route path="/catalogo" element={<Catalog />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByText('Frieren')
  await userEvent.type(screen.getByLabelText('Nome do anime'), 'zzz ')
  expect(await screen.findByText('Nenhum anime encontrado.')).toBeInTheDocument()
  expect(location).toBe('/catalogo?q=zzz')
  await userEvent.click(screen.getByText('menu'))
  expect(await screen.findByText('Frieren')).toBeInTheDocument()
  expect(screen.getByLabelText('Nome do anime')).toHaveValue('')
  await new Promise((r) => setTimeout(r, 500))
  expect(location).toBe('/catalogo')
})

it('trocar o gênero logo depois de digitar não perde nem a busca nem o gênero', async () => {
  browse.mockResolvedValue({ media: [], hasNextPage: false, total: 0 })
  renderAt('/catalogo')
  await userEvent.type(screen.getByLabelText('Nome do anime'), 'mob')
  await userEvent.selectOptions(screen.getByLabelText('Gênero'), 'Drama')
  await waitFor(() => expect(location).toBe('/catalogo?genero=Drama&q=mob'))
  expect(screen.getByLabelText('Nome do anime')).toHaveValue('mob')
})

it('ao abrir, a lista guardada da última vez já aparece; a nova entra quando chega', async () => {
  let arrive!: (p: BrowsePage) => void
  browse.mockImplementation(() => new Promise<BrowsePage>((ok) => (arrive = ok)))
  renderAt('/catalogo')
  // a chave é a dos filtros que a página pediu
  const asked = JSON.stringify(browse.mock.calls[0][0])
  writeStored(`animes:${asked}`, { media: [anime(9, 'Guardado')], hasNextPage: true, total: 10 })
  // outra abertura da mesma lista
  renderAt('/catalogo')
  expect(screen.getByText('Guardado')).toBeInTheDocument()
  await act(async () => arrive({ media: [anime(1, 'Novo')], hasNextPage: false, total: 1 }))
  expect(await screen.findByText('Novo')).toBeInTheDocument()
  expect(screen.queryByText('Guardado')).toBeNull()
})

it('busca não é guardada', async () => {
  browse.mockResolvedValue({ media: [anime(1, 'Frieren')], hasNextPage: false, total: 1 })
  renderAt('/catalogo?q=frieren')
  expect(await screen.findByText('Frieren')).toBeInTheDocument()
  expect(Object.keys(localStorage).filter((k) => k.startsWith('aniradar:guardado:v1:animes'))).toEqual([])
})

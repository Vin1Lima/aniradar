import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TitleDetail } from '../api/cinemeta'

const api = vi.hoisted(() => ({ getTitle: vi.fn<(type: string, id: string) => Promise<TitleDetail>>() }))
vi.mock('../api/cinemeta', async (orig) => ({ ...(await orig<typeof import('../api/cinemeta')>()), getTitle: api.getTitle }))

const helper = vi.hoisted(() => ({
  helperOnline: vi.fn<() => Promise<boolean>>(),
  fetchFeedText: vi.fn<(url: string) => Promise<string>>(),
  addTorrent: vi.fn<(input: unknown) => Promise<string>>(),
  removeTorrent: vi.fn<(hash: string) => Promise<void>>(),
}))
vi.mock('../lib/helper', () => ({
  ...helper,
  torrentInfo: () => new Promise(() => {}),
  streamUrl: (hash: string, index: number) => `http://helper/stream/${hash}/${index}`,
}))

import { loadList } from '../lib/list'
import { saveResume } from '../lib/resume'
import { clearSourcesCache } from '../lib/sources'
import { recordWatched } from '../lib/watched'
import TitlePage from './TitlePage'

const base: TitleDetail = {
  id: 'tt1160419',
  type: 'movie',
  name: 'Duna',
  poster: null,
  year: '2021',
  rating: '8.0',
  tmdbId: null,
  background: null,
  logo: null,
  description: 'Paul Atreides vai para Arrakis.',
  genres: ['Sci-Fi', 'Adventure'],
  cast: ['Timothée Chalamet'],
  director: ['Denis Villeneuve'],
  runtime: '155 min',
  trailer: null,
  episodes: [],
}

const TORRENTIO = [{ id: 't', name: 'Torrentio', manifestUrl: 'https://t.test/manifest.json', base: 'https://t.test', idPrefixes: ['tt', 'kitsu'] }]

const stream = (title: string, hash: string) => ({ name: 'Torrentio', title, infoHash: hash.repeat(40) })

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/titulo/:type/:id" element={<TitlePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
  clearSourcesCache()
  vi.unstubAllGlobals()
  HTMLMediaElement.prototype.load = vi.fn()
  HTMLMediaElement.prototype.pause = vi.fn()
  for (const fn of Object.values(helper)) fn.mockReset()
  helper.helperOnline.mockResolvedValue(true)
  helper.removeTorrent.mockResolvedValue()
  api.getTitle.mockReset()
})

it('filme: Assistir pede as versões pelo IMDb e toca a melhor', async () => {
  localStorage.setItem('aniradar:addons:v1', JSON.stringify(TORRENTIO))
  api.getTitle.mockResolvedValue(base)
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          streams: [
            stream('Dune 2021 2160p REMUX\n👤 300 💾 58 GB', 'a'),
            stream('Duna 2021 1080p WEB-DL Dublado\n👤 80 💾 2.4 GB', 'b'),
          ],
        }),
      ),
  )
  vi.stubGlobal('fetch', fetchMock)
  helper.addTorrent.mockResolvedValue('b'.repeat(40))
  open('/titulo/movie/tt1160419')

  expect(await screen.findByRole('heading', { name: 'Duna' })).toBeInTheDocument()
  expect(screen.getByText('Ficção científica')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Assistir Duna' }))
  expect(fetchMock).toHaveBeenCalledWith('https://t.test/stream/movie/tt1160419.json', expect.anything())
  expect(helper.addTorrent.mock.calls[0][0]).toEqual({ magnet: expect.stringContaining('b'.repeat(40)) })
  expect(await screen.findByLabelText('Player')).toBeInTheDocument()
  expect(screen.getByText(/Escolhida:/)).toHaveTextContent('dublado em português')
})

it('série: escolhe a temporada e toca o episódio pelo id tt:temporada:episódio', async () => {
  localStorage.setItem('aniradar:addons:v1', JSON.stringify(TORRENTIO))
  const ep = (season: number, episode: number, released = '2008-01-21T00:00:00Z') => ({
    id: `tt0903747:${season}:${episode}`,
    season,
    episode,
    name: `Ep ${season}x${episode}`,
    released,
    thumbnail: null,
    overview: null,
  })
  api.getTitle.mockResolvedValue({
    ...base,
    id: 'tt0903747',
    type: 'series',
    name: 'Breaking Bad',
    episodes: [ep(1, 1), ep(1, 2), ep(2, 1), ep(2, 2, '2999-01-01T00:00:00Z')],
  })
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ streams: [stream('Breaking Bad S02E01 1080p\n👤 50', 'c')] })))
  vi.stubGlobal('fetch', fetchMock)
  helper.addTorrent.mockResolvedValue('c'.repeat(40))
  open('/titulo/series/tt0903747')

  await userEvent.click(await screen.findByRole('tab', { name: 'Temporada 2' }))
  expect(screen.getByText('Ep 2x1')).toBeInTheDocument()
  expect(screen.queryByText('Ep 1x1')).toBeNull()
  // episódio que ainda não saiu não tem botão de assistir
  const future = screen.getByText('Ep 2x2').closest('li')!
  expect(within(future).queryByRole('button', { name: /Assistir/ })).toBeNull()
  expect(future).toHaveTextContent('Estreia 01/01/2999')

  await userEvent.click(screen.getByRole('button', { name: 'Assistir T2E1' }))
  expect(fetchMock).toHaveBeenCalledWith('https://t.test/stream/series/tt0903747:2:1.json', expect.anything())
  expect(await screen.findByText('Breaking Bad — T2E1')).toBeInTheDocument()
})

it('sem add-on de filmes oferece adicionar o Torrentio', async () => {
  localStorage.setItem(
    'aniradar:addons:v1',
    JSON.stringify([{ ...TORRENTIO[0], manifestUrl: 'https://t.test/nyaa/manifest.json', idPrefixes: ['kitsu'] }]),
  )
  api.getTitle.mockResolvedValue(base)
  const manifest = {
    id: 'com.stremio.torrentio.addon',
    name: 'Torrentio',
    resources: ['stream'],
    types: ['movie', 'series', 'anime'],
    idPrefixes: ['tt', 'kitsu'],
  }
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest))))
  open('/titulo/movie/tt1160419')

  await userEvent.click(await screen.findByRole('button', { name: 'Adicionar o Torrentio' }))
  expect(await screen.findByRole('button', { name: 'Assistir Duna' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Adicionar o Torrentio' })).toBeNull()
  expect(JSON.parse(localStorage.getItem('aniradar:addons:v1')!)).toHaveLength(2)
})

it('id que não é do IMDb não busca nada', () => {
  open('/titulo/movie/abc')
  expect(screen.getByText('Título não encontrado.')).toBeInTheDocument()
  expect(api.getTitle).not.toHaveBeenCalled()
})

it('adiciona o filme à lista e marca como visto', async () => {
  api.getTitle.mockResolvedValue(base)
  open('/titulo/movie/tt1160419')
  await userEvent.click(await screen.findByRole('button', { name: '+ Adicionar à lista' }))
  expect(loadList(localStorage).tt1160419).toMatchObject({ kind: 'movie', title: 'Duna', status: 'PLANNING', totalEpisodes: 1 })
  // filme não tem contagem de episódios
  expect(screen.queryByRole('button', { name: 'Próximo episódio' })).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'Visto')
  expect(loadList(localStorage).tt1160419.status).toBe('COMPLETED')
})

it('série entra na lista com o total de episódios sem os especiais', async () => {
  const ep = (season: number, episode: number) => ({
    id: `tt0903747:${season}:${episode}`, season, episode, name: 'x', released: null, thumbnail: null, overview: null,
  })
  api.getTitle.mockResolvedValue({ ...base, id: 'tt0903747', type: 'series', name: 'Breaking Bad', episodes: [ep(0, 1), ep(1, 1), ep(1, 2), ep(2, 1)] })
  open('/titulo/series/tt0903747')
  await userEvent.click(await screen.findByRole('button', { name: '+ Adicionar à lista' }))
  await userEvent.click(screen.getByRole('button', { name: 'Próximo episódio' }))
  expect(loadList(localStorage).tt0903747).toMatchObject({ kind: 'series', totalEpisodes: 3, progress: 1, status: 'WATCHING' })
})

describe('continuar a série', () => {
  const ep = (season: number, episode: number, released = '2008-01-21T00:00:00Z') => ({
    id: `tt0903747:${season}:${episode}`, season, episode, name: `Ep ${season}x${episode}`, released, thumbnail: null, overview: null,
  })
  beforeEach(() => {
    localStorage.setItem('aniradar:addons:v1', JSON.stringify(TORRENTIO))
    api.getTitle.mockResolvedValue({
      ...base,
      id: 'tt0903747',
      type: 'series',
      name: 'Breaking Bad',
      episodes: [ep(1, 1), ep(1, 2), ep(2, 1), ep(2, 2, '2999-01-01T00:00:00Z')],
    })
    helper.addTorrent.mockResolvedValue('c'.repeat(40))
  })
  const watched = (episode: string, resumeKey: string) =>
    recordWatched({ id: 'tt0903747', kind: 'series', title: 'Breaking Bad', cover: '' }, episode, resumeKey)

  it('abre na temporada do episódio, marca qual é e um botão continua dele', async () => {
    watched('2:1', 'Breaking Bad — T2E1')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ streams: [stream('Breaking Bad S02E01 1080p\n👤 50', 'c')] })))
    vi.stubGlobal('fetch', fetchMock)
    open('/titulo/series/tt0903747?ep=2%3A1')
    expect(await screen.findByRole('tab', { name: 'Temporada 2' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Ep 2x1').closest('li')).toHaveAttribute('aria-current', 'true')
    await userEvent.click(screen.getByRole('button', { name: '▶ Continuar T2E1' }))
    expect(fetchMock).toHaveBeenCalledWith('https://t.test/stream/series/tt0903747:2:1.json', expect.anything())
    expect(await screen.findByText('Breaking Bad — T2E1')).toBeInTheDocument()
    // tocando, o botão não tem o que oferecer
    expect(screen.queryByRole('button', { name: /Continuar/ })).toBeNull()
  })

  it('episódio terminado: oferece o seguinte, mesmo em outra temporada', async () => {
    watched('1:2', 'k')
    saveResume('k', 1000, 1400)
    saveResume('k', 1390, 1400)
    open('/titulo/series/tt0903747')
    expect(await screen.findByRole('button', { name: '▶ Assistir T2E1' })).toBeInTheDocument()
  })

  it('terminou o último que saiu: sem botão', async () => {
    watched('2:1', 'k')
    saveResume('k', 1000, 1400)
    saveResume('k', 1390, 1400)
    open('/titulo/series/tt0903747')
    await screen.findByRole('tab', { name: 'Temporada 2' })
    expect(screen.queryByRole('button', { name: /^▶ (Continuar|Assistir) T/ })).toBeNull()
  })

  it('episódio do link que não existe: abre normal', async () => {
    open('/titulo/series/tt0903747?ep=9%3A9')
    expect(await screen.findByRole('tab', { name: 'Temporada 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', { name: /Continuar/ })).toBeNull()
  })
})

it('série: tocar grava a contagem por todas as temporadas e a página marca os vistos', async () => {
  localStorage.setItem('aniradar:addons:v1', JSON.stringify(TORRENTIO))
  const ep = (season: number, episode: number) => ({
    id: `tt0903747:${season}:${episode}`, season, episode, name: `Ep ${season}x${episode}`, released: null, thumbnail: null, overview: null,
  })
  api.getTitle.mockResolvedValue({ ...base, id: 'tt0903747', type: 'series', name: 'Breaking Bad', episodes: [ep(0, 1), ep(1, 1), ep(1, 2), ep(2, 1), ep(2, 2)] })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ streams: [stream('Breaking Bad S02E01 1080p\n👤 50', 'c')] }))))
  helper.addTorrent.mockResolvedValue('c'.repeat(40))
  localStorage.setItem('aniradar:list:v1', JSON.stringify({
    tt0903747: { id: 'tt0903747', kind: 'series', title: 'Breaking Bad', cover: '', status: 'WATCHING', progress: 3, score: null, totalEpisodes: 4, updatedAt: 1 },
  }))
  open('/titulo/series/tt0903747')
  expect((await screen.findByText('Ep 1x1')).closest('li')).toHaveTextContent('✓ Visto')
  await userEvent.click(screen.getByRole('tab', { name: 'Temporada 2' }))
  expect(screen.getByText('Ep 2x1').closest('li')).toHaveTextContent('✓ Visto')
  expect(screen.getByText('Ep 2x2').closest('li')).not.toHaveTextContent('✓ Visto')
  await userEvent.click(screen.getByRole('button', { name: 'Assistir T2E1' }))
  expect(await screen.findByLabelText('Player')).toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem('aniradar:watched:v1')!).tt0903747).toMatchObject({ episode: '2:1', ordinal: 3 })
})

it('no app, pede os trechos de pular só pelo número do IMDb', async () => {
  localStorage.setItem('aniradar:addons:v1', JSON.stringify(TORRENTIO))
  window.aniradar = {
    desktop: true,
    helperUrl: 'http://h',
    mpv: {
      status: async () => ({ found: true }),
      choose: async () => ({ found: true }),
      prepare: async () => {},
      play: async () => {},
      parts: async () => {},
      stop: async () => {},
      show: async () => {},
      onEvent: () => () => {},
    },
    player: null as never,
  }
  const episode = { id: 'tt0903747:2:1', season: 2, episode: 1, name: 'Um', released: '2008-01-21T00:00:00Z', thumbnail: null, overview: null }
  api.getTitle.mockResolvedValue({ ...base, id: 'tt0903747', type: 'series', name: 'Breaking Bad', episodes: [episode] })
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('t.test') ? { streams: [stream('BB S02E01 1080p\n👤 50', 'c')] } : {})))
  vi.stubGlobal('fetch', fetchMock)
  helper.addTorrent.mockResolvedValue('c'.repeat(40))
  try {
    open('/titulo/series/tt0903747')
    await userEvent.click(await screen.findByRole('button', { name: 'Assistir T2E1' }))
    await screen.findByLabelText('Player')
    expect(fetchMock.mock.calls.map((c) => c[0]).filter((u) => u.includes('theintrodb'))).toEqual([
      'https://api.theintrodb.org/v4/media?imdb_id=tt0903747&season=2&episode=1&details=true',
    ])
  } finally {
    delete window.aniradar
  }
})

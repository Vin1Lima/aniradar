import { afterEach, describe, expect, it, vi } from 'vitest'
import { catalogPath, getCatalog, getTitle, seasonsOf, toDetail, toSummary } from './cinemeta'

afterEach(() => vi.unstubAllGlobals())

describe('catalogPath', () => {
  it('monta lista, gênero, página e busca', () => {
    expect(catalogPath('movie')).toBe('movie/top')
    expect(catalogPath('series', { sort: 'imdbRating', genre: 'Sci-Fi', skip: 50 })).toBe(
      'series/imdbRating/genre=Sci-Fi&skip=50',
    )
    // a busca ignora gênero e ordem
    expect(catalogPath('movie', { search: ' duna 2 ', genre: 'Drama', sort: 'imdbRating' })).toBe('movie/top/search=duna%202')
  })
})

describe('toSummary', () => {
  it('lê o que vem do catálogo e recusa ids que não são do IMDb', () => {
    expect(
      toSummary({ imdb_id: 'tt0111161', name: 'Um Sonho de Liberdade', type: 'movie', poster: 'p', releaseInfo: '1994', imdbRating: '9.3' }, 'movie'),
    ).toEqual({ id: 'tt0111161', type: 'movie', name: 'Um Sonho de Liberdade', poster: 'p', year: '1994', rating: '9.3' })
    expect(toSummary({ id: 'kitsu:1', name: 'X' }, 'movie')).toBeNull()
    expect(toSummary({ imdb_id: 'tt1' }, 'movie')).toBeNull()
  })
})

describe('toDetail', () => {
  it('ordena os episódios, acha o trailer e lê elenco e gêneros', () => {
    const d = toDetail(
      {
        imdb_id: 'tt0903747',
        moviedb_id: 1396,
        name: 'Breaking Bad',
        type: 'series',
        genres: ['Crime', 'Drama'],
        cast: ['Bryan Cranston'],
        trailers: [{ source: 'VFkjBy2b50Q', type: 'Trailer' }],
        videos: [
          { id: 'tt0903747:2:1', season: 2, episode: 1, name: 'Seven Thirty-Seven' },
          { id: 'tt0903747:1:2', season: 1, number: 2, name: "Cat's in the Bag..." },
          { id: 'tt0903747:1:1', season: 1, episode: 1, name: 'Pilot', thumbnail: 't.jpg', released: '2008-01-21T05:00:00.000Z' },
          { season: 1, name: 'sem número' },
        ],
      },
      'series',
    )!
    expect(d.episodes.map((e) => e.id)).toEqual(['tt0903747:1:1', 'tt0903747:1:2', 'tt0903747:2:1'])
    expect(d.episodes[0]).toMatchObject({ season: 1, episode: 1, name: 'Pilot', thumbnail: 't.jpg' })
    expect(d.tmdbId).toBe('1396')
    expect(d.trailer).toBe('VFkjBy2b50Q')
    expect(d.genres).toEqual(['Crime', 'Drama'])
    expect(d.cast).toEqual(['Bryan Cranston'])
  })
})

it('seasonsOf deixa os especiais por último', () => {
  const e = (season: number) => ({ id: '', season, episode: 1, name: '', released: null, thumbnail: null, overview: null })
  expect(seasonsOf([e(0), e(2), e(1), e(2)])).toEqual([1, 2, 0])
})

it('getCatalog usa o servidor de catálogos e o de busca', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ metas: [{ imdb_id: 'tt1', name: 'A', type: 'movie' }, { imdb_id: 'tt1', name: 'A' }] })))
  vi.stubGlobal('fetch', fetchMock)
  expect(await getCatalog('movie', { genre: 'Action' })).toHaveLength(1)
  expect(fetchMock).toHaveBeenLastCalledWith('https://cinemeta-catalogs.strem.io/top/catalog/movie/top/genre=Action.json', expect.anything())
  await getCatalog('series', { search: 'dark' })
  expect(fetchMock).toHaveBeenLastCalledWith('https://v3-cinemeta.strem.io/catalog/series/top/search=dark.json', expect.anything())
})

it('getTitle avisa quando o título não existe', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ meta: null }))))
  await expect(getTitle('movie', 'tt0')).rejects.toMatchObject({ name: 'NotFoundError', message: 'Esse título não está no catálogo.' })
})

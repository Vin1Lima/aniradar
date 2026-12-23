import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { animeNumbers, clearAnizipCache } from './anizip'

const AOT2 = {
  mappings: { imdb_id: 'tt2560140', themoviedb_id: '1429' },
  episodes: {
    '1': { seasonNumber: 2, episodeNumber: 1 },
    S1: { seasonNumber: 0, episodeNumber: 4 },
    '2': { seasonNumber: null, episodeNumber: null },
  },
}

beforeEach(clearAnizipCache)
afterEach(() => vi.unstubAllGlobals())

it('traz os números do IMDb e do TMDB e a temporada de cada episódio', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(AOT2)))
  vi.stubGlobal('fetch', fetchMock)
  const n = await animeNumbers(25777)
  expect(fetchMock).toHaveBeenCalledWith('https://api.ani.zip/mappings?mal_id=25777', expect.anything())
  expect(n).toMatchObject({ imdbId: 'tt2560140', tmdbId: '1429' })
  expect(n!.episodes.get(1)).toEqual({ season: 2, episode: 1 })
  expect(n!.episodes.has(2)).toBe(false)
  await animeNumbers(25777)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('anime que o serviço não conhece, ou resposta estranha, não quebra', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  expect(await animeNumbers(1)).toBeNull()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ mappings: { imdb_id: 7, themoviedb_id: 'x' } }))))
  expect(await animeNumbers(2)).toMatchObject({ imdbId: null, tmdbId: null })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAnizipCache } from '../api/anizip'
import { clearKitsuCache } from '../api/kitsu'
import { clearSourcesCache, gatherTitleVersions, gatherVersions, matchesTitle } from './sources'
import type { Version } from './versions'

const v = (title: string, details: string[] = []): Version => ({ key: title, source: 'Torrentio', title, details })

it('aceita pelo nome, pelo ano do filme ou pelo código do episódio', () => {
  const dune = { name: 'Dune', year: '2021' }
  expect(matchesTitle(v('Dune.2021.1080p.WEB-DL'), dune)).toBe(true)
  expect(matchesTitle(v('Duna (2021) 1080p Dublado'), dune)).toBe(true)
  expect(matchesTitle(v('[SOSSubs] Pocket Monsters (Pokemon) - Full Series', ['AG110 - Rune Gym.mkv']), dune)).toBe(false)

  const bb = { name: 'Breaking Bad', season: 2, episode: 1 }
  expect(matchesTitle(v('Breaking Bad S02 Complete 1080p'), bb)).toBe(true)
  expect(matchesTitle(v('Pack Temporada 2', ['Serie.S02E01.mkv']), bb)).toBe(true)
  expect(matchesTitle(v('Pack Temporada 2', ['Serie.2x01.mkv']), bb)).toBe(true)
  expect(matchesTitle(v('Outra Serie S02E10'), bb)).toBe(false)
  expect(matchesTitle(v('Spider-Man.No.Way.Home.2021.2160p'), { name: 'Spider-Man: No Way Home' })).toBe(true)
})

it('na série, marca as versões que parecem ser de outra temporada', async () => {
  const streams = [
    { name: 'T', title: 'Breaking Bad T4 720p Dual\n04 - CAPITULO 01.mkv\n👤 6', infoHash: 'a'.repeat(40) },
    { name: 'T', title: 'Breaking Bad S01\nBreaking.Bad.S01E01.mkv\n👤 6', infoHash: 'b'.repeat(40) },
  ]
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ streams }))))
  const addon = { id: 't', name: 'T', manifestUrl: 'https://d.test/manifest.json', base: 'https://d.test' }
  const { versions } = await gatherTitleVersions({ imdbId: 'tt1', name: 'Breaking Bad', season: 1, episode: 1, addons: [addon] })
  expect(versions.map((v) => v.doubt)).toEqual(['parece ser de outra temporada', undefined])
  vi.unstubAllGlobals()
})

it('aceita o código do episódio em português (T1E1)', () => {
  const q = { name: "Frieren: Beyond Journey's End", season: 1, episode: 1 }
  expect(matchesTitle(v('Frieren e a Jornada para o Além - T1E1 (LEG 720p)'), q)).toBe(true)
  expect(matchesTitle(v('Frieren e a Jornada para o Além - T1E12 (LEG 720p)'), q)).toBe(false)
})

describe('cada add-on é perguntado pelo número que ele entende', () => {
  /** rede de mentira: números do anime e, por endereço do add-on, o que ele devolve */
  let asked: string[]
  let answers: Record<string, string>
  let anizip: unknown
  let kitsuId: string | null
  let broken: string[]
  const addon = (id: string, idPrefixes?: string[]) => ({
    id,
    name: id,
    manifestUrl: `https://${id}.test/manifest.json`,
    base: `https://${id}.test`,
    ...(idPrefixes ? { idPrefixes } : {}),
  })
  const ask = (addons: ReturnType<typeof addon>[], extra: { episode?: number; movie?: boolean } = {}) =>
    gatherVersions({ episode: 1, idMal: 25777, movie: false, feedVersions: [], addons, ...extra })

  beforeEach(() => {
    clearSourcesCache()
    clearAnizipCache()
    clearKitsuCache()
    asked = []
    answers = {}
    broken = []
    kitsuId = '8671'
    anizip = {
      mappings: { imdb_id: 'tt2560140', themoviedb_id: '1429' },
      episodes: { '1': { seasonNumber: 2, episodeNumber: 1 } },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        // o ajudante está desligado
        if (url.startsWith('http://127.0.0.1')) throw new TypeError('offline')
        if (url.startsWith('https://kitsu.io/')) {
          const data = kitsuId ? [{ relationships: { item: { data: { type: 'anime', id: kitsuId } } } }] : []
          return new Response(JSON.stringify({ data }))
        }
        if (url.startsWith('https://api.ani.zip/')) {
          asked.push('ani.zip')
          return new Response(JSON.stringify(anizip))
        }
        const path = url.replace('https://', '').replace('.test/stream', '').replace('.json', '')
        asked.push(path)
        if (broken.includes(path)) return new Response('', { status: 500 })
        const title = answers[path]
        return new Response(JSON.stringify({ streams: title ? [{ title, url: `https://v.test/${title}` }] : [] }))
      }),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('no anime, add-on só de IMDb recebe a temporada e o episódio do IMDb', async () => {
    answers['imdb/series/tt2560140:2:1'] = 'achou'
    const r = await ask([addon('imdb', ['tt'])])
    expect(r.versions.map((x) => x.title)).toEqual(['achou'])
    expect(r.noKitsu).toBe(false)
  })

  it('sem resultado num número, tenta o próximo que o add-on entende', async () => {
    answers['a/series/tmdb:1429:2:1'] = 'achou'
    const r = await ask([addon('a', ['tt', 'tmdb'])])
    expect(asked.filter((x) => x !== 'ani.zip')).toEqual(['a/series/tt2560140:2:1', 'a/series/tmdb:1429:2:1'])
    expect(r.versions.map((x) => x.title)).toEqual(['achou'])
  })

  it('achou pelo Kitsu: não pergunta de novo nem consulta o ani.zip', async () => {
    answers['t/series/kitsu:8671:1'] = 'achou'
    await ask([addon('t', ['tt', 'kitsu'])])
    expect(asked).toEqual(['t/series/kitsu:8671:1'])
  })

  it('add-on que não disse o que busca não recebe o número do MAL', async () => {
    await ask([addon('x')])
    expect(asked.filter((x) => x !== 'ani.zip')).toEqual(['x/series/kitsu:8671:1', 'x/series/tt2560140:2:1', 'x/series/tmdb:1429:2:1'])
  })

  it('erro na primeira pergunta avisa e não insiste; erro numa pergunta extra não é falha', async () => {
    broken = ['a/series/tt2560140:2:1', 'b/series/tmdb:1429:2:1']
    const r = await ask([addon('a', ['tt', 'tmdb']), addon('b', ['tt', 'tmdb'])])
    expect(r.failed).toEqual(['a'])
    expect(asked).not.toContain('a/series/tmdb:1429:2:1')
  })

  it('junta o que todos os add-ons acharam', async () => {
    answers['m/series/mal:25777:1'] = 'pelo MAL'
    answers['k/series/kitsu:8671:1'] = 'pelo Kitsu'
    answers['i/series/tt2560140:2:1'] = 'pelo IMDb'
    const r = await ask([addon('m', ['mal']), addon('k', ['kitsu']), addon('i', ['tt'])])
    expect(r.versions.map((x) => x.title)).toEqual(['pelo MAL', 'pelo Kitsu', 'pelo IMDb'])
  })

  it('anime fora do Kitsu ainda é buscado pelo IMDb', async () => {
    kitsuId = null
    answers['t/series/tt2560140:2:1'] = 'achou'
    const r = await ask([addon('t', ['tt', 'kitsu'])])
    expect(r.versions).toHaveLength(1)
    expect(r.noKitsu).toBe(false)
  })

  it('avisa quando falta o número de que o add-on precisa', async () => {
    kitsuId = null
    expect((await ask([addon('k', ['kitsu'])])).noKitsu).toBe(true)
    // episódio que o ani.zip não sabe em que temporada fica: melhor não perguntar do que errar
    expect((await ask([addon('i', ['tt'])], { episode: 9 })).noKitsu).toBe(true)
    expect(asked).toEqual(['ani.zip'])
  })

  it('filme de anime vai sem temporada', async () => {
    answers['i/movie/tmdb:1429'] = 'achou'
    const r = await ask([addon('i', ['tt', 'tmdb'])], { movie: true })
    expect(asked).toContain('i/movie/tt2560140')
    expect(r.versions).toHaveLength(1)
  })

  it('pelo TMDB depois da 1ª temporada, marca a dúvida: ele divide as temporadas de outro jeito', async () => {
    answers['a/series/tmdb:1429:2:1'] = 'achou'
    expect((await ask([addon('a', ['tmdb'])])).versions[0].doubt).toBe('pode ser outro episódio (temporadas do TMDB)')
    anizip = { mappings: { themoviedb_id: '1429' }, episodes: { '1': { seasonNumber: 1, episodeNumber: 1 } } }
    clearAnizipCache()
    answers['a/series/tmdb:1429:1:1'] = 'achou'
    expect((await ask([addon('a', ['tmdb'])])).versions[0].doubt).toBeUndefined()
  })

  it('versão que não diz nome nenhum fica, com a dúvida; a que diz outro nome sai', async () => {
    const q = { imdbId: 'tt0063350', name: 'Night of the Living Dead', year: '1968', addons: [addon('p', ['tt'])] }
    answers['p/movie/tt0063350'] = '💾 1.51 GB'
    const { versions } = await gatherTitleVersions(q)
    expect(versions.map((x) => [x.title, x.doubt])).toEqual([['💾 1.51 GB', 'o add-on não diz o nome do arquivo']])
    clearSourcesCache()
    answers['p/movie/tt0063350'] = 'Servidor 1 - Dublado 1080p WEB-DL'
    expect((await gatherTitleVersions(q)).versions).toHaveLength(1)
    clearSourcesCache()
    answers['p/movie/tt0063350'] = 'Pocket Monsters 1080p 1.5 GB'
    expect((await gatherTitleVersions(q)).versions).toEqual([])
  })

  it('em filmes e séries, usa o TMDB quando o IMDb não acha', async () => {
    answers['a/series/tmdb:1396:1:2'] = 'Breaking Bad T1E2'
    const q = { imdbId: 'tt0903747', tmdbId: '1396', name: 'Breaking Bad', season: 1, episode: 2 }
    const r = await gatherTitleVersions({ ...q, addons: [addon('a', ['tt', 'tmdb']), addon('k', ['kitsu'])] })
    expect(asked).toEqual(['a/series/tt0903747:1:2', 'a/series/tmdb:1396:1:2'])
    expect(r.versions.map((x) => x.title)).toEqual(['Breaking Bad T1E2'])
    expect((await gatherTitleVersions({ ...q, addons: [addon('k', ['kitsu'])] })).noAddon).toBe(true)
  })
})

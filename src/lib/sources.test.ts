import { afterEach, expect, it, vi } from 'vitest'
import { clearSourcesCache, gatherTitleVersions, matchesTitle } from './sources'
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

it('vídeo direto com o nome em português e sem ano vale (o add-on foi perguntado pelo número)', () => {
  const direct = (title: string, ...details: string[]): Version => ({ ...v(title, details), url: 'https://cdn.test/v' })
  const movie = { name: 'Inside Out 2', year: '2024' }
  expect(matchesTitle(direct('🐦‍🔥 Divertida Mente 2', '🇧🇷 Dublado'), movie)).toBe(true)
  expect(matchesTitle(direct('Divertida Mente (2015)', '🇧🇷 Dublado'), movie)).toBe(false)
  expect(matchesTitle(v('Divertida Mente 2'), movie)).toBe(false)

  const series = { name: 'Squid Game', season: 1, episode: 1 }
  expect(matchesTitle(direct('🐦‍🔥 Round 6', '⏸️ T01 EP01'), series)).toBe(true)
  expect(matchesTitle(direct('🐦‍🔥 Round 6', '⏸️ T01 EP02'), series)).toBe(false)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  clearSourcesCache()
})

it('add-on que bloqueou fica 10 minutos sem ser perguntado, e a lista diz por quê', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const fetch = vi.fn(async () => new Response('', { status: 429 }))
  vi.stubGlobal('fetch', fetch)
  const addon = { id: 'b', name: 'Brazuca', manifestUrl: 'https://b.test/manifest.json', base: 'https://b.test' }
  const ask = (imdbId: string) => gatherTitleVersions({ imdbId, name: 'X', addons: [addon] })
  expect(await ask('tt1')).toMatchObject({ versions: [], failed: [], limited: ['Brazuca'] })
  expect(await ask('tt2')).toMatchObject({ limited: ['Brazuca'] })
  expect(fetch).toHaveBeenCalledTimes(1)
  vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1)
  await ask('tt2')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('o Anime Fire é perguntado pelo próprio app, não como um servidor de add-on', async () => {
  const { gatherVersions } = await import('./sources')
  const { ANIME_FIRE } = await import('./addons')
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (raw: string) => {
      // as páginas do site vão pelo ajudante, com o endereço dentro do pedido
      const url = decodeURIComponent(String(raw))
      asked.push(url)
      const body = String(url).includes('/mappings')
        ? { data: [{ relationships: { item: { data: { type: 'anime', id: '46474' } } } }] }
        : String(url).includes('kitsu.io/api/edge/anime/46474')
          ? { data: { attributes: { canonicalTitle: 'Sousou no Frieren', titles: {}, episodeCount: 28, subtype: 'TV' } } }
          : String(url).includes('/animes/pesquisar')
            ? { data: [{ id: 'Mp2', titles: { JP: 'Sousou no Frieren' } }] }
            : String(url).includes('/anime/Mp2')
              ? { data: { hero: { id: 'Mp2', titles: {} }, seasons: [], episodes: [{ id: 'e1', number: 1, season: 1 }] } }
              : { data: { streams: [{ audio: 'dublado', url: 'https://v.test/h.jpg', qualities: ['1080p'] }] } }
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }
    }),
  )
  const found = await gatherVersions({ episode: 1, idMal: 52991, movie: false, addons: [ANIME_FIRE], feedVersions: [] })
  expect(found.failed).toEqual([])
  expect(found.versions.map((v) => [v.source, v.title, v.url, v.resolution])).toEqual([
    ['Anime Fire', 'Sousou no Frieren - Episódio 1', 'https://v.test/h.jpg', 1080],
  ])
  expect(asked.some((u) => u.startsWith('vistream://'))).toBe(false)
  // o site é lido pelo ajudante, que se apresenta como o player
  expect(asked.some((u) => u.includes('/feed?url=https://api.animefire.one/animes/pesquisar') && u.endsWith('&ua=ViStream'))).toBe(true)
})

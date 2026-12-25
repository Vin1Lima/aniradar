import { expect, it, vi } from 'vitest'
import { animeFireStreams, pickAnime, pickEpisode, plain } from './animefire'
import type { KitsuAnime } from '../api/kitsu'

const API = 'https://api.animefire.one'

const FRIEREN = { id: 'Mp2', titles: { BR: 'Frieren e a Jornada para o Além', US: 'Frieren: Beyond Journey’s End', JP: 'Sousou no Frieren' } }
const JJK = { id: 'sKY', titles: { BR: 'Jujutsu Kaisen' } }
const JJK0 = { id: 'Ycb', titles: { BR: 'Jujutsu Kaisen 0: O Filme', US: 'Jujutsu Kaisen 0' } }

const ep = (id: string, number: number, season: number | null = 1) => ({ id, number, season })

/** Um site de mentira: responde pelo endereço pedido e guarda o que foi pedido. */
function site(pages: Record<string, unknown>) {
  const asked: string[] = []
  const getJson = vi.fn(async (url: string) => {
    asked.push(url)
    const key = Object.keys(pages).find((k) => url.startsWith(`${API}${k}`))
    if (!key) throw new Error(`não esperado: ${url}`)
    return pages[key]
  })
  return { getJson, asked }
}

const kitsu = (list: KitsuAnime[]) => async (id: string) => {
  const found = list.find((a) => a.id === id)
  if (!found) throw new Error(`Kitsu sem ${id}`)
  return found
}

it('compara nomes sem acento, pontuação nem "dublado"', () => {
  expect(plain('Frieren: Beyond Journey’s End')).toBe(plain("frieren beyond journey's end"))
  expect(plain('Naruto (Dublado)')).toBe('naruto')
  expect(plain('Jujutsu Kaisen 0')).not.toBe(plain('Jujutsu Kaisen'))
})

it('só aceita o anime de nome igual: outro anime é pior do que nada', () => {
  expect(pickAnime([JJK0, JJK], ['Jujutsu Kaisen'])).toBe(JJK)
  expect(pickAnime([JJK0], ['Jujutsu Kaisen'])).toBeNull()
  expect(pickAnime([FRIEREN], ['Sousou no Frieren'])).toBe(FRIEREN)
})

it('acha o episódio pela contagem corrida, somando o começo de cada temporada do site', () => {
  const onePiece = {
    hero: JJK,
    seasons: [
      { number: 1, first_episode_number: 1 },
      { number: 2, first_episode_number: 62 },
    ],
    episodes: [ep('a', 1), ep('b', 61), ep('c', 1, 2), ep('d', 2, 2)],
  }
  expect(pickEpisode(onePiece, 61, false)?.id).toBe('b')
  expect(pickEpisode(onePiece, 62, false)?.id).toBe('c')
  expect(pickEpisode(onePiece, 63, false)?.id).toBe('d')
  expect(pickEpisode(onePiece, 99, false)).toBeNull()
})

it('filme: o único vídeo da página', () => {
  const film = { hero: JJK0, seasons: [], episodes: [ep('f', 1, null)] }
  expect(pickEpisode(film, 1, true)?.id).toBe('f')
})

it('entrega o dublado e o legendado do episódio pedido, com a qualidade', async () => {
  const { getJson, asked } = site({
    '/animes/pesquisar': { data: [FRIEREN] },
    '/anime/Mp2': { data: { hero: FRIEREN, seasons: [{ number: 1, first_episode_number: 1 }], episodes: [ep('e1', 1), ep('e2', 2)] } },
    '/episode/e2': {
      data: {
        streams: [
          { audio: 'dublado', is_mtl: false, is_offline: false, url: 'https://v.test/dub/h.jpg', qualities: ['480p', '720p', '1080p'] },
          { audio: 'legendado', is_mtl: true, is_offline: false, url: 'https://v.test/leg/h.jpg', qualities: ['480p', '720p'] },
          { audio: 'legendado', is_mtl: false, is_offline: true, url: 'https://v.test/off/h.jpg', qualities: ['720p'] },
          { audio: 'dublado', is_mtl: false, is_offline: false, url: null },
        ],
      },
    },
  })
  const anime = kitsu([{ id: '46474', titles: ['Sousou no Frieren', 'Frieren: Beyond Journey’s End'], episodes: 28, tv: true, prequel: null }])
  const streams = await animeFireStreams('series/kitsu:46474:2', { getJson, anime })
  expect(streams).toEqual([
    {
      addon: 'Anime Fire',
      title: 'Sousou no Frieren - Episódio 2',
      details: ['Dublado · até 1080p'],
      url: 'https://v.test/dub/h.jpg',
      resolution: 1080,
      hls: true,
    },
    {
      addon: 'Anime Fire',
      title: 'Sousou no Frieren - Episódio 2',
      details: ['Legendado (tradução automática) · até 720p'],
      url: 'https://v.test/leg/h.jpg',
      resolution: 720,
      hls: true,
    },
  ])
  expect(asked[0]).toBe(`${API}/animes/pesquisar?v=3&page=1&q=Sousou%20no%20Frieren`)
  expect(asked).toContain(`${API}/anime/Mp2?v=3`)
  expect(asked).toContain(`${API}/episode/e2?v=3`)
})

it('temporada seguinte: o site junta tudo no primeiro anime, e a conta soma os episódios de antes', async () => {
  const { getJson, asked } = site({
    '/animes/pesquisar': { data: [JJK0, JJK] },
    '/anime/sKY': {
      data: { hero: JJK, seasons: [{ number: 1, first_episode_number: 1 }], episodes: [ep('x1', 1), ep('x25', 25), ep('x26', 26)] },
    },
    '/episode/x26': { data: { streams: [{ audio: 'dublado', is_mtl: false, is_offline: false, url: 'https://v.test/26/h.jpg', qualities: ['720p'] }] } },
  })
  const anime = kitsu([
    { id: '45857', titles: ['Jujutsu Kaisen Season 2', 'Jujutsu Kaisen 2nd Season'], episodes: 23, tv: true, prequel: '42765' },
    { id: '42765', titles: ['Jujutsu Kaisen'], episodes: 24, tv: true, prequel: '44212' },
    { id: '44212', titles: ['Jujutsu Kaisen 0'], episodes: 1, tv: false, prequel: null },
  ])
  const streams = await animeFireStreams('series/kitsu:45857:2', { getJson, anime })
  expect(streams).toEqual([
    {
      addon: 'Anime Fire',
      title: 'Jujutsu Kaisen Season 2 - Episódio 2',
      details: ['Dublado · até 720p', 'No site: Jujutsu Kaisen, episódio 26'],
      url: 'https://v.test/26/h.jpg',
      resolution: 720,
      hls: true,
    },
  ])
  // o filme que vem antes na história não entra na conta nem na busca
  expect(asked.some((u) => u.includes('Jujutsu%20Kaisen%200'))).toBe(false)
})

it('filme: procura pelo nome e entrega o vídeo da página', async () => {
  const { getJson } = site({
    '/animes/pesquisar': { data: [JJK, JJK0] },
    '/anime/Ycb': { data: { hero: JJK0, seasons: [], episodes: [ep('f', 1, null)] } },
    '/episode/f': { data: { streams: [{ audio: 'legendado', is_mtl: false, is_offline: false, url: 'https://v.test/f/h.jpg', qualities: ['1080p'] }] } },
  })
  const anime = kitsu([{ id: '44212', titles: ['Jujutsu Kaisen 0'], episodes: 1, tv: false, prequel: null }])
  const streams = await animeFireStreams('movie/kitsu:44212', { getJson, anime })
  expect(streams).toEqual([
    { addon: 'Anime Fire', title: 'Jujutsu Kaisen 0', details: ['Legendado · até 1080p'], url: 'https://v.test/f/h.jpg', resolution: 1080, hls: true },
  ])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const { getJson, asked } = site({ '/animes/pesquisar': { data: [JJK0] } })
  const anime = kitsu([{ id: '1', titles: ['Um Anime Qualquer'], episodes: 12, tv: true, prequel: null }])
  expect(await animeFireStreams('series/kitsu:1:3', { getJson, anime })).toEqual([])
  expect(asked.every((u) => u.includes('/animes/pesquisar'))).toBe(true)
})

it('pedido que não é de anime do Kitsu não vai ao site', async () => {
  const { getJson } = site({})
  expect(await animeFireStreams('series/tt0903747:1:1', { getJson, anime: kitsu([]) })).toEqual([])
  expect(getJson).not.toHaveBeenCalled()
})

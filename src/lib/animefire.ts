// Fonte embutida do site Anime Fire: animes dublados e legendados em português, em vídeo direto.
// No celular isso vem das extensões (app à parte); aqui o próprio ViStream pergunta ao site, e por isso
// vale também no PC e na TV. O caminho é o mesmo dos add-ons: "series/kitsu:ID:EPISÓDIO" -> vídeos.
import type { KitsuAnime } from '../api/kitsu'
import { ANIME_FIRE } from './addons'
import type { AddonStream } from './addons'
import { siteDeps } from './fontes/base'

const API = 'https://api.animefire.one'
const PATH = /^(series|movie)\/kitsu:(\d+)(?::(\d+))?$/
/** quantos nomes do mesmo anime são tentados na busca do site */
const MAX_NAMES = 3
/** quantas temporadas para trás a conta volta */
const MAX_SEASONS = 8

export interface FireAnime {
  id: string
  /** nome em cada língua: BR, US, JP */
  titles: Record<string, string>
}

interface FireSeason {
  number: number
  first_episode_number: number
}

interface FireEpisode {
  id: string
  number: number
  season: number | null
}

export interface FireDetails {
  hero: FireAnime
  seasons: FireSeason[]
  episodes: FireEpisode[]
}

interface FireStream {
  audio?: string
  url?: string | null
  is_offline?: boolean
  is_mtl?: boolean
  qualities?: string[]
}

export interface FireDeps {
  /** lê uma página do site (direto ou pelo ajudante, que não esbarra na trava do navegador) */
  getJson: (url: string) => Promise<unknown>
  anime: (kitsuId: string) => Promise<KitsuAnime>
}

/** Nome só com letras e números: o site escreve "Naruto (Dublado)" e usa outra pontuação. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(dublado|legendado|dub|leg)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

/** O anime do site com nome igual a um dos pedidos. Na dúvida, nenhum: outro anime é pior do que nada. */
export function pickAnime(found: FireAnime[], names: string[]): FireAnime | null {
  const wanted = new Set(names.map(plain).filter(Boolean))
  return found.find((a) => Object.values(a.titles ?? {}).some((t) => typeof t === 'string' && wanted.has(plain(t)))) ?? null
}

/**
 * O episódio pela contagem corrida do anime. O site reparte em temporadas do jeito dele (One Piece tem 23)
 * e diz em que número cada uma começa; o que vale é número do episódio + começo da temporada.
 */
export function pickEpisode(details: FireDetails, count: number, movie: boolean): FireEpisode | null {
  const episodes = details.episodes ?? []
  if (movie) return episodes.length === 1 ? episodes[0] : (episodes.find((e) => e.number === 1) ?? null)
  const first = new Map((details.seasons ?? []).map((s) => [s.number, s.first_episode_number]))
  return episodes.find((e) => e.number + (first.get(e.season ?? 1) ?? 1) - 1 === count) ?? null
}

const list = <T>(body: unknown): T[] => {
  const data = (body as { data?: unknown } | null)?.data
  return Array.isArray(data) ? (data as T[]) : []
}

function toStreams(streams: FireStream[], title: string, where: string | null): AddonStream[] {
  return streams.flatMap((s): AddonStream[] => {
    if (s.is_offline || typeof s.url !== 'string' || !/^https?:\/\//i.test(s.url)) return []
    const best = Math.max(0, ...(s.qualities ?? []).map((q) => parseInt(q, 10) || 0))
    const audio = (s.audio === 'dublado' ? 'Dublado' : 'Legendado') + (s.is_mtl ? ' (tradução automática)' : '')
    return [
      {
        addon: ANIME_FIRE.name,
        title,
        details: [best ? `${audio} · até ${best}p` : audio, ...(where ? [where] : [])],
        url: s.url,
        ...(best ? { resolution: best } : {}),
        // o site dá à lista de pedaços o nome "h.jpg"
        hls: true,
      },
    ]
  })
}

/** Os vídeos de um episódio ("series/kitsu:46474:2") ou filme ("movie/kitsu:44212") no Anime Fire. */
export async function animeFireStreams(
  path: string,
  deps: FireDeps = siteDeps,
): Promise<AddonStream[]> {
  const m = PATH.exec(path)
  if (!m) return []
  const movie = m[1] === 'movie'
  const number = m[3] ? Number(m[3]) : 1
  const wanted = await deps.anime(m[2])

  const find = async (names: string[]): Promise<FireAnime | null> => {
    for (const name of names.slice(0, MAX_NAMES)) {
      const found = list<FireAnime>(await deps.getJson(`${API}/animes/pesquisar?v=3&page=1&q=${encodeURIComponent(name)}`))
      const match = pickAnime(found, names)
      if (match) return match
    }
    return null
  }

  // O site junta as temporadas no primeiro anime e conta os episódios corridos (o 1 da 2ª de Jujutsu Kaisen
  // é o 25 lá). Sem achar pelo próprio nome, volta pelas temporadas anteriores somando os episódios delas.
  let match = await find(wanted.titles)
  let before = 0
  for (let node = wanted, i = 0; !match && !movie && node.prequel && i < MAX_SEASONS; i++) {
    node = await deps.anime(node.prequel)
    // um filme no meio da história não entra na conta dos episódios nem tem a página da série
    if (!node.tv) continue
    if (node.episodes == null) return []
    before += node.episodes
    match = await find(node.titles)
  }
  if (!match) return []

  const details = (await deps.getJson(`${API}/anime/${encodeURIComponent(match.id)}?v=3`)) as { data?: FireDetails } | null
  const episode = details?.data ? pickEpisode(details.data, number + before, movie) : null
  if (!episode) return []
  const playback = (await deps.getJson(`${API}/episode/${encodeURIComponent(episode.id)}?v=3`)) as {
    data?: { streams?: FireStream[] }
  } | null
  const streams = Array.isArray(playback?.data?.streams) ? playback.data.streams : []
  const name = wanted.titles[0] ?? Object.values(match.titles)[0] ?? 'Anime'
  const site = Object.values(match.titles)[0] ?? name
  return toStreams(
    streams,
    movie ? name : `${name} - Episódio ${number}`,
    before > 0 ? `No site: ${site}, episódio ${number + before}` : null,
  )
}

// Filmes e séries pelo Cinemeta, o catálogo aberto do Stremio (dados do IMDb, sem chave de acesso).
// Os números do IMDb ("tt…") são os mesmos que os add-ons de torrent usam para achar os vídeos.

import { NotFoundError } from './errors'

export type TitleType = 'movie' | 'series'

export interface TitleSummary {
  id: string
  type: TitleType
  name: string
  poster: string | null
  year: string | null
  rating: string | null
}

export interface TitleEpisode {
  id: string
  season: number
  episode: number
  name: string
  released: string | null
  thumbnail: string | null
  overview: string | null
}

export interface TitleDetail extends TitleSummary {
  /** número no TMDB */
  tmdbId: string | null
  background: string | null
  logo: string | null
  description: string | null
  genres: string[]
  cast: string[]
  director: string[]
  runtime: string | null
  /** id do vídeo no YouTube */
  trailer: string | null
  episodes: TitleEpisode[]
}

export type CatalogSort = 'top' | 'imdbRating' | 'year'

export const GENRES = [
  'Action',
  'Adventure',
  'Animation',
  'Biography',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'History',
  'Horror',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Sport',
  'Thriller',
  'War',
  'Western',
] as const

export const GENRE_PT: Record<string, string> = {
  Action: 'Ação',
  Adventure: 'Aventura',
  Animation: 'Animação',
  Biography: 'Biografia',
  Comedy: 'Comédia',
  Crime: 'Crime',
  Documentary: 'Documentário',
  Drama: 'Drama',
  Family: 'Família',
  Fantasy: 'Fantasia',
  History: 'História',
  Horror: 'Terror',
  Mystery: 'Mistério',
  Romance: 'Romance',
  'Sci-Fi': 'Ficção científica',
  Sport: 'Esporte',
  Thriller: 'Suspense',
  War: 'Guerra',
  Western: 'Faroeste',
  'Reality-TV': 'Reality',
  'Talk-Show': 'Talk show',
  'Game-Show': 'Game show',
}

const BASE = 'https://v3-cinemeta.strem.io'
const CATALOGS = 'https://cinemeta-catalogs.strem.io/top'
const TIMEOUT_MS = 20_000

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []

async function getJson(url: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`O catálogo de filmes e séries respondeu com erro ${res.status}.`)
  return (await res.json()) as Record<string, unknown>
}

export function toSummary(raw: unknown, fallbackType: TitleType): TitleSummary | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  const id = str(m.imdb_id) ?? str(m.id)
  const name = str(m.name)
  if (!id || !/^tt\d+$/.test(id) || !name) return null
  const type = m.type === 'movie' || m.type === 'series' ? m.type : fallbackType
  return {
    id,
    type,
    name,
    poster: str(m.poster),
    year: str(m.releaseInfo) ?? (m.year != null ? String(m.year) : null),
    rating: str(m.imdbRating),
  }
}

/** Caminho do catálogo: "movie/top/genre=Action&skip=50". */
export function catalogPath(
  type: TitleType,
  opts: { sort?: CatalogSort; genre?: string; search?: string; skip?: number } = {},
): string {
  const extra: string[] = []
  if (opts.search?.trim()) extra.push(`search=${encodeURIComponent(opts.search.trim())}`)
  else {
    if (opts.genre) extra.push(`genre=${encodeURIComponent(opts.genre)}`)
    if (opts.skip) extra.push(`skip=${opts.skip}`)
  }
  const sort = opts.search?.trim() ? 'top' : (opts.sort ?? 'top')
  return `${type}/${sort}${extra.length ? `/${extra.join('&')}` : ''}`
}

export async function getCatalog(
  type: TitleType,
  opts: { sort?: CatalogSort; genre?: string; search?: string; skip?: number } = {},
): Promise<TitleSummary[]> {
  const path = catalogPath(type, opts)
  // a busca só existe no servidor principal; as listas prontas ficam no de catálogos
  const base = opts.search?.trim() ? `${BASE}/catalog` : `${CATALOGS}/catalog`
  const data = await getJson(`${base}/${path}.json`)
  const metas = Array.isArray(data.metas) ? data.metas : []
  const seen = new Set<string>()
  return metas.flatMap((m) => {
    const s = toSummary(m, type)
    if (!s || seen.has(s.id)) return []
    seen.add(s.id)
    return [s]
  })
}

export function toDetail(raw: unknown, type: TitleType): TitleDetail | null {
  const summary = toSummary(raw, type)
  if (!summary) return null
  const m = raw as Record<string, unknown>
  const trailers = Array.isArray(m.trailers) ? (m.trailers as Record<string, unknown>[]) : []
  const trailer = trailers.map((t) => str(t?.source)).find((s) => !!s && /^[\w-]{11}$/.test(s)) ?? null
  const videos = Array.isArray(m.videos) ? (m.videos as Record<string, unknown>[]) : []
  const episodes = videos
    .flatMap((v): TitleEpisode[] => {
      const season = Number(v?.season)
      const episode = Number(v?.episode ?? v?.number)
      if (!Number.isInteger(season) || !Number.isInteger(episode) || episode < 1) return []
      return [
        {
          id: str(v.id) ?? `${summary.id}:${season}:${episode}`,
          season,
          episode,
          name: str(v.name) ?? str(v.title) ?? `Episódio ${episode}`,
          released: str(v.released) ?? str(v.firstAired),
          thumbnail: str(v.thumbnail),
          overview: str(v.overview) ?? str(v.description),
        },
      ]
    })
    .sort((a, b) => a.season - b.season || a.episode - b.episode)
  return {
    ...summary,
    tmdbId: /^\d+$/.test(String(m.moviedb_id ?? '')) ? String(m.moviedb_id) : null,
    background: str(m.background),
    logo: str(m.logo),
    description: str(m.description),
    genres: strList(m.genres ?? m.genre),
    cast: strList(m.cast),
    director: strList(m.director),
    runtime: str(m.runtime),
    trailer,
    episodes,
  }
}

export async function getTitle(type: TitleType, id: string): Promise<TitleDetail> {
  const data = await getJson(`${BASE}/meta/${type}/${encodeURIComponent(id)}.json`)
  const detail = toDetail(data.meta, type)
  if (!detail) throw new NotFoundError('Esse título não está no catálogo.')
  return detail
}

/** Temporadas em ordem, com os especiais (temporada 0) por último. */
export function seasonsOf(episodes: TitleEpisode[]): number[] {
  const list = [...new Set(episodes.map((e) => e.season))]
  return list.sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b))
}

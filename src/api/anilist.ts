import type { Season } from '../lib/season'
import type { StreamingEpisode } from '../lib/episodes'
import type { Airing, Media } from './types'
import { NotFoundError } from './errors'

const ENDPOINT = 'https://graphql.anilist.co'
const CACHE_MS = 5 * 60 * 1000
const TIMEOUT_MS = 15_000

export type AniListErrorKind = 'rate-limit' | 'network' | 'server'

export class AniListError extends Error {
  kind: AniListErrorKind
  constructor(message: string, kind: AniListErrorKind) {
    super(message)
    this.name = 'AniListError'
    this.kind = kind
  }
}

const cache = new Map<string, { at: number; promise: Promise<unknown> }>()

export function clearCache() {
  cache.clear()
}

async function request<T>(query: string, variables: object): Promise<T> {
  let res: Response
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal,
    })
  } catch {
    throw new AniListError('Sem conexão', 'network')
  }
  if (res.status === 429) throw new AniListError('Limite de consultas', 'rate-limit')
  if (res.status === 404) throw new NotFoundError('Anime não encontrado.')
  let body: { data?: T; errors?: { message: string }[] }
  try {
    body = await res.json()
  } catch {
    if (signal.aborted) throw new AniListError('Sem conexão', 'network')
    throw new AniListError(`Resposta inválida (${res.status})`, 'server')
  }
  if (!res.ok || body.errors?.length || !body.data) {
    throw new AniListError(body.errors?.[0]?.message ?? `Erro ${res.status}`, 'server')
  }
  return body.data
}

export function anilistQuery<T>(query: string, variables: object): Promise<T> {
  const key = query + JSON.stringify(variables)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise as Promise<T>
  const promise = request<T>(query, variables)
  cache.set(key, { at: Date.now(), promise })
  promise.catch(() => cache.delete(key))
  return promise
}

const MEDIA_FIELDS = `
  id
  idMal
  title { romaji english native }
  synonyms
  coverImage { extraLarge large color }
  bannerImage
  description(asHtml: false)
  genres
  averageScore
  episodes
  status
  format
  season
  seasonYear
  studios(isMain: true) { nodes { name } }
  nextAiringEpisode { episode airingAt timeUntilAiring }
  externalLinks { site url type language icon color }
  trailer { id site thumbnail }
`

export const GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha',
  'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports',
  'Supernatural', 'Thriller',
]

export async function getSeasonAnime(season: Season, year: number, page = 1): Promise<Media[]> {
  const data = await anilistQuery<{ Page: { media: Media[] } }>(
    `query ($season: MediaSeason, $year: Int, $page: Int) {
      Page(page: $page, perPage: 30) {
        media(season: $season, seasonYear: $year, type: ANIME, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_FIELDS} }
      }
    }`,
    { season, year, page },
  )
  return data.Page.media
}

export async function getAnime(id: number): Promise<Media> {
  const data = await anilistQuery<{ Media: Media }>(
    `query ($id: Int) { Media(id: $id, type: ANIME) { ${MEDIA_FIELDS} } }`,
    { id },
  )
  return data.Media
}

export interface AniListEpisodeInfo {
  official: StreamingEpisode[]
  aired: { episode: number; airingAt: number }[]
  /** nomes dos outros animes da franquia (continuações, filmes), para não confundir um com o outro */
  related?: string[]
}

interface RelatedNode {
  type: string | null
  title: { romaji: string | null; english: string | null } | null
  synonyms: string[] | null
}

export async function getAniListEpisodeInfo(id: number): Promise<AniListEpisodeInfo> {
  const data = await anilistQuery<{
    Media: {
      streamingEpisodes: StreamingEpisode[] | null
      airingSchedule: { nodes: { episode: number; airingAt: number }[] } | null
      relations: { nodes: (RelatedNode | null)[] | null } | null
    }
  }>(
    `query ($id: Int) {
      Media(id: $id, type: ANIME) {
        streamingEpisodes { title url site thumbnail }
        airingSchedule(notYetAired: false, perPage: 50) { nodes { episode airingAt } }
        relations { nodes { type title { romaji english } synonyms } }
      }
    }`,
    { id },
  )
  return {
    official: data.Media.streamingEpisodes ?? [],
    aired: data.Media.airingSchedule?.nodes ?? [],
    related: (data.Media.relations?.nodes ?? [])
      .filter((n) => n?.type === 'ANIME')
      .flatMap((n) => [n!.title?.romaji, n!.title?.english, ...(n!.synonyms ?? [])])
      .filter((t): t is string => !!t),
  }
}

export type SortKey = 'POPULARITY_DESC' | 'SCORE_DESC' | 'START_DATE_DESC' | 'TITLE_ROMAJI'

export const SORTS: { value: SortKey; label: string }[] = [
  { value: 'POPULARITY_DESC', label: 'Popularidade' },
  { value: 'SCORE_DESC', label: 'Nota' },
  { value: 'START_DATE_DESC', label: 'Mais recentes' },
  { value: 'TITLE_ROMAJI', label: 'Título' },
]

export const FORMATS = [
  { value: 'TV', label: 'TV' },
  { value: 'MOVIE', label: 'Filme' },
  { value: 'OVA', label: 'OVA' },
  { value: 'ONA', label: 'ONA' },
  { value: 'SPECIAL', label: 'Especial' },
  { value: 'TV_SHORT', label: 'TV curta' },
]

export const STATUSES = [
  { value: 'RELEASING', label: 'Em exibição' },
  { value: 'FINISHED', label: 'Finalizado' },
  { value: 'NOT_YET_RELEASED', label: 'Ainda não lançado' },
]

export interface BrowseFilters {
  search?: string
  genre?: string
  year?: number
  format?: string
  status?: string
  sort?: SortKey
}

export interface BrowsePage {
  media: Media[]
  hasNextPage: boolean
  total: number
}

export async function browseAnime(filters: BrowseFilters, page: number): Promise<BrowsePage> {
  const variables: Record<string, unknown> = { page }
  const search = filters.search?.trim()
  if (search) variables.search = search
  if (filters.genre) variables.genre = filters.genre
  if (filters.year) variables.year = filters.year
  if (filters.format) variables.format = filters.format
  if (filters.status) variables.status = filters.status
  variables.sort = filters.sort ?? (search ? 'SEARCH_MATCH' : 'POPULARITY_DESC')
  const data = await anilistQuery<{
    Page: { pageInfo: { hasNextPage: boolean; total: number }; media: Media[] }
  }>(
    `query ($page: Int, $search: String, $genre: String, $year: Int, $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort]) {
      Page(page: $page, perPage: 30) {
        pageInfo { hasNextPage total }
        media(search: $search, genre: $genre, seasonYear: $year, format: $format, status: $status, type: ANIME, sort: $sort, isAdult: false) { ${MEDIA_FIELDS} }
      }
    }`,
    variables,
  )
  return {
    media: data.Page.media,
    hasNextPage: data.Page.pageInfo.hasNextPage,
    total: data.Page.pageInfo.total,
  }
}

export async function getAiringSchedule(
  mediaIds: number[],
  from: number,
  to: number,
): Promise<Airing[]> {
  if (mediaIds.length === 0) return []
  const data = await anilistQuery<{ Page: { airingSchedules: Airing[] } }>(
    `query ($ids: [Int], $from: Int, $to: Int) {
      Page(perPage: 50) {
        airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) {
          episode
          airingAt
          media { ${MEDIA_FIELDS} }
        }
      }
    }`,
    { ids: [...mediaIds].sort((a, b) => a - b), from, to },
  )
  return data.Page.airingSchedules
}

import type { Season } from '../lib/season'
import type { Airing, Media } from './types'

const ENDPOINT = 'https://graphql.anilist.co'
const CACHE_MS = 5 * 60 * 1000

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
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
    })
  } catch {
    throw new AniListError('Sem conexão', 'network')
  }
  if (res.status === 429) throw new AniListError('Limite de consultas', 'rate-limit')
  let body: { data?: T; errors?: { message: string }[] }
  try {
    body = await res.json()
  } catch {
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
  title { romaji english native }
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

export async function searchAnime(opts: {
  search?: string
  genre?: string
  year?: number
}): Promise<Media[]> {
  const variables: Record<string, unknown> = {}
  if (opts.search?.trim()) variables.search = opts.search.trim()
  if (opts.genre) variables.genre = opts.genre
  if (opts.year) variables.year = opts.year
  variables.sort = variables.search ? 'SEARCH_MATCH' : 'POPULARITY_DESC'
  const data = await anilistQuery<{ Page: { media: Media[] } }>(
    `query ($search: String, $genre: String, $year: Int, $sort: [MediaSort]) {
      Page(perPage: 30) {
        media(search: $search, genre: $genre, seasonYear: $year, type: ANIME, sort: $sort, isAdult: false) { ${MEDIA_FIELDS} }
      }
    }`,
    variables,
  )
  return data.Page.media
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

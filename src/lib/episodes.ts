import type { Media } from '../api/types'

/** Episódio em formato único, venha do MyAnimeList, do Kitsu ou do AniList. */
export interface Episode {
  number: number
  title: string | null
  /** título alternativo (romaji ou japonês transliterado) */
  altTitle: string | null
  /** data ISO ou AAAA-MM-DD */
  aired: string | null
  filler: boolean
  recap: boolean
  thumbnail: string | null
}

export interface EpisodePage {
  episodes: Episode[]
  hasNextPage: boolean
}

/** Episódio num serviço oficial (vem do AniList: hoje quase sempre a Crunchyroll). */
export interface OfficialEpisode {
  number: number
  title: string
  url: string
  site: string
  thumbnail: string | null
}

export interface StreamingEpisode {
  title: string | null
  url: string | null
  site: string | null
  thumbnail: string | null
}

const PER_PAGE = 100

export function parseStreamingEpisodes(list: StreamingEpisode[]): Map<number, OfficialEpisode> {
  const map = new Map<number, OfficialEpisode>()
  for (const s of list) {
    const m = s.title?.match(/^Epis(?:ode|ódio)\s+(\d+)\s*[-–:]\s*(.+)$/i)
    if (!m || !s.url || !/^https?:\/\//i.test(s.url)) continue
    const number = Number(m[1])
    if (!map.has(number)) {
      map.set(number, {
        number,
        title: m[2].trim(),
        url: s.url.replace(/^http:/i, 'https:'),
        site: s.site ?? 'Serviço oficial',
        thumbnail: s.thumbnail,
      })
    }
  }
  return map
}

/** Última fonte: monta a lista 1..N com o que o AniList sabe. */
export function buildAniListEpisodes(
  info: {
    total: number | null
    nextAiring: Media['nextAiringEpisode']
    official: Map<number, OfficialEpisode>
    aired: { episode: number; airingAt: number }[]
  },
  page: number,
): EpisodePage {
  const known = [
    info.nextAiring ? info.nextAiring.episode - 1 : 0,
    ...info.aired.map((a) => a.episode),
    ...info.official.keys(),
  ]
  const total = info.total ?? Math.max(0, ...known)
  const dates = new Map(info.aired.map((a) => [a.episode, new Date(a.airingAt * 1000).toISOString()]))
  const start = (page - 1) * PER_PAGE + 1
  const end = Math.min(total, page * PER_PAGE)
  const episodes: Episode[] = []
  for (let n = start; n <= end; n++) {
    const off = info.official.get(n)
    episodes.push({
      number: n,
      title: off?.title ?? null,
      altTitle: null,
      aired: dates.get(n) ?? null,
      filler: false,
      recap: false,
      thumbnail: off?.thumbnail ?? null,
    })
  }
  return { episodes, hasNextPage: end < total }
}

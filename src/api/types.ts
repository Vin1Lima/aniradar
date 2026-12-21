import type { Season } from '../lib/season'

export interface ExternalLink {
  site: string
  url: string
  type: string
  language: string | null
  icon: string | null
  color: string | null
}

export interface Media {
  id: number
  /** número do anime no MyAnimeList */
  idMal: number | null
  title: { romaji: string | null; english: string | null; native: string | null }
  /** outros nomes do anime (servem para achar o episódio no feed de torrents) */
  synonyms: string[]
  coverImage: { extraLarge: string; large: string; color: string | null }
  bannerImage: string | null
  description: string | null
  genres: string[]
  averageScore: number | null
  episodes: number | null
  status: string
  format: string | null
  season: Season | null
  seasonYear: number | null
  studios: { nodes: { name: string }[] }
  nextAiringEpisode: { episode: number; airingAt: number; timeUntilAiring: number } | null
  externalLinks: ExternalLink[]
  trailer: { id: string | null; site: string | null; thumbnail: string | null } | null
}

export interface Airing {
  episode: number
  airingAt: number
  media: Media
}

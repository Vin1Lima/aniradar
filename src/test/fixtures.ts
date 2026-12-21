import type { Media } from '../api/types'

export function makeMedia(over: Partial<Media> = {}): Media {
  return {
    id: 1,
    idMal: 52991,
    title: { romaji: 'Sousou no Frieren', english: 'Frieren', native: '葬送のフリーレン' },
    synonyms: [],
    coverImage: { extraLarge: 'xl.jpg', large: 'l.jpg', color: '#e4a15d' },
    bannerImage: null,
    description: 'Uma elfa<br>viaja.',
    genres: ['Adventure', 'Drama'],
    averageScore: 90,
    episodes: 12,
    status: 'RELEASING',
    format: 'TV',
    season: 'FALL',
    seasonYear: 2026,
    studios: { nodes: [{ name: 'Madhouse' }] },
    nextAiringEpisode: null,
    externalLinks: [],
    trailer: null,
    ...over,
  }
}

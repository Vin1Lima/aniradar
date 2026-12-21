import type { FeedItem } from './feed'

/** Marca, no endereço do feed padrão, onde entra o nome do anime (ex.: `...&q={q}`). */
export const QUERY_MARK = '{q}'

/** Troca `{q}` pelo termo de busca; sem a marca, o endereço fica como está. */
export function feedUrlFor(template: string, query: string): string {
  return template.split(QUERY_MARK).join(encodeURIComponent(query.trim()))
}

/** Minúsculas, sem acentos nem pontuação, com espaço nas pontas (para achar palavras inteiras). */
export function norm(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `
}

/** Tira o grupo, a resolução e o resto entre colchetes ou parênteses, e a extensão do arquivo. */
function clean(title: string): string {
  return title
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, ' ')
    .replace(/\.(mkv|mp4|avi|webm)\s*$/i, ' ')
}

const SEASON_MARK = /\b(?:s\d{1,2}|season \d+|\d+(?:st|nd|rd|th) season|part \d+|cour \d+)\b/

interface Parsed {
  season: number | null
  episode: number
}

/** Número do episódio no que vem depois do nome do anime; null para pacotes (batch) e intervalos. */
export function parseEpisode(rest: string): Parsed | null {
  if (/\bbatch\b|\bcomplete\b/.test(rest)) return null
  if (/^\s*(?:s\d{1,2}\s*)?-?\s*\d{1,4}\s*[-~]\s*\d{1,4}\b/.test(rest)) return null

  let season: number | null = null
  let episode: number | null = null
  let m = rest.match(/\bs(\d{1,2})\s*e(\d{1,4})(?:v\d)?\b/)
  if (m) {
    season = Number(m[1])
    episode = Number(m[2])
  } else if ((m = rest.match(/^\s*(?:s(\d{1,2})\s+)?(?:-\s*)?(\d{1,4})(?:v\d)?(?:\s|$)/))) {
    season = m[1] ? Number(m[1]) : null
    episode = Number(m[2])
  } else if ((m = rest.match(/\b(?:ep|episode|e)\s*(\d{1,4})(?:v\d)?\b/))) {
    episode = Number(m[1])
  }
  if (episode == null) return null

  if (season == null) {
    const s = rest.match(/\bseason (\d+)\b|\b(\d+)(?:st|nd|rd|th) season\b|\bs(\d{1,2})\b/)
    if (s) season = Number(s[1] ?? s[2] ?? s[3])
  }
  return { season, episode }
}

/** Itens do feed que são o episódio `episode` de um anime com algum destes nomes. */
export function findEpisode(items: FeedItem[], names: string[], episode: number): FeedItem[] {
  const keys = [...new Set(names.map(norm))].filter((k) => k.trim().length >= 3)
  return items.filter((item) => {
    const text = norm(clean(item.title))
    return keys.some((key) => {
      const at = text.indexOf(key)
      if (at < 0) return false
      const parsed = parseEpisode(text.slice(at + key.length - 1))
      if (!parsed || parsed.episode !== episode) return false
      // "Nome S2 - 01" é a 2ª temporada: só vale se o próprio nome já diz a temporada
      return parsed.season == null || parsed.season === 1 || SEASON_MARK.test(key)
    })
  })
}

/** O melhor lançamento: mais seeds; empate fica com o mais novo. */
export function bestRelease(items: FeedItem[]): FeedItem | null {
  return (
    [...items].sort(
      (a, b) =>
        (b.seeders ?? -1) - (a.seeders ?? -1) ||
        (b.date ? Date.parse(b.date) : 0) - (a.date ? Date.parse(a.date) : 0),
    )[0] ?? null
  )
}

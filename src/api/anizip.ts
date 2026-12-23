// ani.zip: liga o número do anime no MyAnimeList aos do IMDb e do TMDB e diz em que temporada cada
// episódio fica lá ("Attack on Titan 2", episódio 1 = temporada 2, episódio 1). Serve para os
// add-ons que não conhecem o Kitsu nem o MyAnimeList. Aceita pedidos do navegador, sem chave.

const BASE = 'https://api.ani.zip/mappings'
const TIMEOUT_MS = 10_000
const CACHE_MS = 60 * 60 * 1000

export interface AnimeNumbers {
  imdbId: string | null
  tmdbId: string | null
  /** pelo número do episódio neste anime; só os que têm temporada conhecida */
  episodes: Map<number, { season: number; episode: number }>
}

const cache = new Map<number, { at: number; promise: Promise<AnimeNumbers | null> }>()

export function clearAnizipCache() {
  cache.clear()
}

function parse(data: unknown): AnimeNumbers {
  const { mappings, episodes } = (data ?? {}) as {
    mappings?: Record<string, unknown> | null
    episodes?: Record<string, Record<string, unknown> | null> | null
  }
  const imdb = String(mappings?.imdb_id ?? '')
  const tmdb = String(mappings?.themoviedb_id ?? '')
  const found: AnimeNumbers['episodes'] = new Map()
  for (const [key, e] of Object.entries(episodes ?? {})) {
    // "S1" é especial, com numeração própria
    if (!/^\d+$/.test(key) || !Number.isInteger(e?.seasonNumber) || !Number.isInteger(e?.episodeNumber)) continue
    found.set(Number(key), { season: e!.seasonNumber as number, episode: e!.episodeNumber as number })
  }
  return {
    imdbId: /^tt\d+$/.test(imdb) ? imdb : null,
    tmdbId: /^\d+$/.test(tmdb) ? tmdb : null,
    episodes: found,
  }
}

/** Os números do anime nos outros catálogos; null se o ani.zip não o conhece. */
export function animeNumbers(idMal: number): Promise<AnimeNumbers | null> {
  const hit = cache.get(idMal)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  const promise = (async () => {
    const res = await fetch(`${BASE}?mal_id=${idMal}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`O ani.zip respondeu com erro ${res.status}.`)
    return parse(await res.json())
  })()
  cache.set(idMal, { at: Date.now(), promise })
  promise.catch(() => cache.delete(idMal))
  return promise
}

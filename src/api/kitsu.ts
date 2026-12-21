// Kitsu: segunda fonte de episódios (títulos, datas e miniaturas), usada quando o MyAnimeList
// não responde. Aceita pedidos direto do navegador e não precisa de chave.
import type { EpisodePage } from '../lib/episodes'

const BASE = 'https://kitsu.io/api/edge'
const PER_PAGE = 20 // máximo do Kitsu
const TIMEOUT_MS = 8000
const CACHE_MS = 10 * 60 * 1000

export class KitsuError extends Error {
  constructor() {
    super('O Kitsu não respondeu agora.')
    this.name = 'KitsuError'
  }
}

const cache = new Map<string, { at: number; promise: Promise<unknown> }>()

export function clearKitsuCache() {
  cache.clear()
}

function get(path: string, params: Record<string, string>): Promise<unknown> {
  const url = `${BASE}${path}?${new URLSearchParams(params)}`
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  const promise = (async () => {
    let res: Response
    try {
      res = await fetch(url, {
        headers: { Accept: 'application/vnd.api+json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new KitsuError()
    }
    if (!res.ok) throw new KitsuError()
    try {
      return await res.json()
    } catch {
      throw new KitsuError()
    }
  })()
  cache.set(url, { at: Date.now(), promise })
  promise.catch(() => cache.delete(url))
  return promise
}

/** Número do anime no Kitsu a partir do número do MyAnimeList (os add-ons do Stremio usam o do Kitsu). */
export async function kitsuIdFromMal(idMal: number): Promise<string | null> {
  const body = (await get('/mappings', {
    'filter[externalSite]': 'myanimelist/anime',
    'filter[externalId]': String(idMal),
    // sem include=item o Kitsu não diz qual anime é
    include: 'item',
    'fields[anime]': 'episodeCount',
  })) as { data?: { relationships?: { item?: { data?: { type?: string; id?: string } } } }[] }
  const item = body?.data?.find((m) => m.relationships?.item?.data?.type === 'anime')?.relationships?.item?.data
  return item?.id ?? null
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

export async function getKitsuEpisodes(idMal: number, page: number): Promise<EpisodePage> {
  const id = await kitsuIdFromMal(idMal)
  if (!id) return { episodes: [], hasNextPage: false }
  const body = (await get(`/anime/${id}/episodes`, {
    'page[limit]': String(PER_PAGE),
    'page[offset]': String((page - 1) * PER_PAGE),
    sort: 'number',
  })) as { data?: { attributes?: Record<string, unknown> }[]; links?: { next?: string } }
  if (!Array.isArray(body?.data)) throw new KitsuError()
  return {
    hasNextPage: typeof body.links?.next === 'string',
    episodes: body.data
      .map((e) => e.attributes ?? {})
      .filter((a) => typeof a.number === 'number')
      .map((a) => {
        const titles = (a.titles ?? {}) as Record<string, unknown>
        const title = str(a.canonicalTitle) ?? str(titles.en_us) ?? str(titles.en)
        const alt = str(titles.en_jp)
        return {
          number: a.number as number,
          title,
          altTitle: alt && alt !== title ? alt : null,
          aired: str(a.airdate),
          filler: false,
          recap: false,
          thumbnail: str((a.thumbnail as { original?: unknown } | null)?.original),
        }
      }),
  }
}

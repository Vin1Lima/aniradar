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

export interface KitsuAnime {
  id: string
  /** o nome principal primeiro, depois os outros (inglês, romaji, português) */
  titles: string[]
  /** quantos episódios tem; null se o Kitsu não sabe */
  episodes: number | null
  /** temporada de série: de TV ou lançada na internet (ONA, como os donghuas); filme, OVA e especial não contam */
  tv: boolean
  /** o anime que vem antes na história, pelo número do Kitsu */
  prequel: string | null
}

/** Um anime do Kitsu com os nomes e o que vem antes dele: serve para achar o anime em sites que juntam as temporadas. */
export async function kitsuAnime(id: string): Promise<KitsuAnime> {
  const body = (await get(`/anime/${id}`, {
    include: 'mediaRelationships.destination',
    'fields[anime]': 'canonicalTitle,titles,episodeCount,subtype',
    'fields[mediaRelationships]': 'role,destination',
  })) as {
    data?: { attributes?: Record<string, unknown> }
    included?: { type?: string; attributes?: { role?: string }; relationships?: { destination?: { data?: { type?: string; id?: string } } } }[]
  }
  const a = body?.data?.attributes
  if (!a) throw new KitsuError()
  const names = (a.titles ?? {}) as Record<string, unknown>
  const titles = [a.canonicalTitle, names.pt_br, names.en, names.en_jp, names.en_us]
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter((t, i, all) => t && all.indexOf(t) === i)
  const before = (body.included ?? []).find(
    (r) => r.type === 'mediaRelationships' && r.attributes?.role === 'prequel' && r.relationships?.destination?.data?.type === 'anime',
  )
  return {
    id,
    titles,
    episodes: typeof a.episodeCount === 'number' ? a.episodeCount : null,
    tv: a.subtype === 'TV' || a.subtype === 'ONA',
    prequel: before?.relationships?.destination?.data?.id ?? null,
  }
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

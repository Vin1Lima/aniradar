// Cliente da API pública do MyAnimeList (Jikan). É sempre um extra: quem usa deve seguir
// funcionando quando ela não responder.
import type { EpisodePage } from '../lib/episodes'

const BASE = 'https://api.jikan.moe/v4'
const GAP_MS = 400
const TIMEOUT_MS = 5000
const CACHE_MS = 10 * 60 * 1000
// depois de uma falha, os próximos pedidos desistem na hora por este tempo, em vez de cada um
// esperar o tempo limite inteiro
const BACKOFF_MS = 10 * 60 * 1000
// pedidos demais: o limite do Jikan é por minuto
const RATE_BACKOFF_MS = 60 * 1000

export class JikanError extends Error {
  /** por quanto tempo não vale a pena pedir de novo (0: o problema é só deste pedido) */
  pause: number
  constructor(pause = 0) {
    super('O MyAnimeList não respondeu agora.')
    this.name = 'JikanError'
    this.pause = pause
  }
}

export interface MalAnime {
  malId: number
  url: string
  score: number | null
  scoredBy: number | null
  rank: number | null
  members: number | null
}

export const malUrl = (idMal: number) => `https://myanimelist.net/anime/${idMal}`

const cache = new Map<string, { at: number; promise: Promise<unknown> }>()
// fila: o Jikan aceita cerca de 3 pedidos por segundo
let queue: Promise<unknown> = Promise.resolve()
let lastAt = 0
let downUntil = 0

export function clearJikanCache() {
  cache.clear()
  queue = Promise.resolve()
  lastAt = 0
  downUntil = 0
}

async function request(path: string, force: boolean): Promise<unknown> {
  // um pedido que esperou na fila confere de novo: o anterior pode ter acabado de falhar
  if (!force && Date.now() < downUntil) throw new JikanError()
  try {
    return await send(path)
  } catch (err) {
    if (err instanceof JikanError && err.pause > 0) downUntil = Date.now() + err.pause
    throw err
  }
}

async function send(path: string): Promise<unknown> {
  const wait = Math.max(0, lastAt + GAP_MS - Date.now())
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
  lastAt = Date.now()
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new JikanError(BACKOFF_MS)
  }
  // 404 e parecidos dizem respeito a um anime só; 5xx é o MAL ou o Jikan fora do ar
  if (!res.ok) throw new JikanError(res.status === 429 ? RATE_BACKOFF_MS : res.status >= 500 ? BACKOFF_MS : 0)
  try {
    return await res.json()
  } catch {
    throw new JikanError()
  }
}

export interface JikanOptions {
  /** ignora a pausa depois de uma falha (botão "Tentar de novo") */
  force?: boolean
}

function get(path: string, opts: JikanOptions = {}): Promise<unknown> {
  const hit = cache.get(path)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  if (!opts.force && Date.now() < downUntil) return Promise.reject(new JikanError())
  if (opts.force) downUntil = 0
  const force = opts.force === true
  const run = queue.then(
    () => request(path, force),
    () => request(path, force),
  )
  queue = run.catch(() => {})
  cache.set(path, { at: Date.now(), promise: run })
  run.catch(() => cache.delete(path))
  return run
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

export async function getMalAnime(idMal: number, opts?: JikanOptions): Promise<MalAnime> {
  const body = (await get(`/anime/${idMal}`, opts)) as { data?: Record<string, unknown> }
  const d = body?.data
  if (!d) throw new JikanError()
  return {
    malId: num(d.mal_id) ?? idMal,
    url: str(d.url) ?? malUrl(idMal),
    score: num(d.score),
    scoredBy: num(d.scored_by),
    rank: num(d.rank),
    members: num(d.members),
  }
}

export async function getMalEpisodes(idMal: number, page: number, opts?: JikanOptions): Promise<EpisodePage> {
  const body = (await get(`/anime/${idMal}/episodes?page=${page}`, opts)) as {
    data?: Record<string, unknown>[]
    pagination?: { has_next_page?: boolean }
  }
  if (!Array.isArray(body?.data)) throw new JikanError()
  return {
    hasNextPage: body.pagination?.has_next_page === true,
    episodes: body.data.map((e, i) => ({
      number: num(e.mal_id) ?? (page - 1) * 100 + i + 1,
      title: str(e.title),
      altTitle: str(e.title_romanji),
      aired: str(e.aired),
      filler: e.filler === true,
      recap: e.recap === true,
      thumbnail: null,
    })),
  }
}

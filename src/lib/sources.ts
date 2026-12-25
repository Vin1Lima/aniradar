// Junta as versões de um vídeo vindas de todas as fontes: add-ons do Stremio e feed RSS.
import { kitsuIdFromMal } from '../api/kitsu'
import { addonServes, AddonLimitError, fetchStreams, imdbStreamPath, isEmbedded, malStreamPath, streamPath } from './addons'
import { isTv } from './desktop'
import { fonteOf } from './fontes'
import { norm } from './match'
import type { Addon, IdPrefix } from './addons'
import { titleDoubt } from './doubt'
import { fromAddon } from './versions'
import type { Version } from './versions'

export interface EpisodeQuery {
  episode: number
  idMal: number | null
  movie: boolean
  addons: Addon[]
  /** versões já achadas no feed RSS padrão */
  feedVersions: Version[]
}

export interface Gathered {
  versions: Version[]
  /** add-ons que não responderam */
  failed: string[]
  /** add-ons que bloquearam por excesso de pedidos */
  limited?: string[]
  /** o anime não está no Kitsu: os add-ons não conseguem buscar */
  noKitsu: boolean
  /** nenhum add-on instalado busca este tipo de vídeo */
  noAddon?: boolean
}

const CACHE_MS = 5 * 60 * 1000
const cache = new Map<string, { at: number; promise: Promise<Version[]> }>()

/** Depois de um bloqueio, o add-on fica este tempo sem ser perguntado. */
const LIMIT_MS = 10 * 60 * 1000
const limitedUntil = new Map<string, number>()

export function clearSourcesCache() {
  cache.clear()
  limitedUntil.clear()
}

/** Resultado de um add-on, guardado por alguns minutos (a lista e o "tocar sozinho" pedem o mesmo). */
function addonVersions(addon: Addon, path: string): Promise<Version[]> {
  const key = `${addon.base}|${path}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  if (Date.now() < (limitedUntil.get(addon.base) ?? 0)) return Promise.reject(new AddonLimitError())
  // fonte embutida não é um servidor de add-on: quem pergunta ao site é o próprio app.
  // Uma que esta versão do app não conhece (veio com a conta, de uma versão mais nova) fica quieta
  // e uma que não vale na TV (veio com a conta, adicionada no PC) também
  const fonte = fonteOf(addon)
  const here = fonte && !(fonte.tv === false && isTv())
  const asked = here ? fonte.streams(path) : isEmbedded(addon) ? Promise.resolve([]) : fetchStreams(addon, path)
  const promise = asked.then((streams) => streams.map(fromAddon))
  cache.set(key, { at: Date.now(), promise })
  promise.catch((err) => {
    cache.delete(key)
    if (err instanceof AddonLimitError) limitedUntil.set(addon.base, Date.now() + LIMIT_MS)
  })
  return promise
}

/** Pergunta a todos os add-ons que entendem esse tipo de id, ao mesmo tempo. */
async function askAddons(addons: Addon[], path: string): Promise<{ versions: Version[]; failed: string[]; limited: string[] }> {
  const results = await Promise.allSettled(addons.map((a) => addonVersions(a, path)))
  const versions: Version[] = []
  const failed: string[] = []
  const limited: string[] = []
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') versions.push(...r.value)
    else if (!addons[i].builtIn) (r.reason instanceof AddonLimitError ? limited : failed).push(addons[i].name)
  })
  return { versions, failed, limited }
}

export async function gatherVersions(q: EpisodeQuery): Promise<Gathered> {
  const kind = q.movie ? 'movie' : 'series'
  const episode = q.movie ? null : q.episode
  // quem busca pelo MAL (a Erai-raws) não depende do Kitsu ligar o anime ao MAL
  const byMal = q.idMal != null ? q.addons.filter((a) => a.idPrefixes?.includes('mal')) : []
  const byKitsu = q.addons.filter((a) => !byMal.includes(a) && addonServes(a, 'kitsu'))
  if (byMal.length === 0 && byKitsu.length === 0) return { versions: q.feedVersions, failed: [], noKitsu: false }

  const malAsk = byMal.length ? askAddons(byMal, malStreamPath(kind, q.idMal!, episode)) : null
  const kitsuId = byKitsu.length && q.idMal != null ? await kitsuIdFromMal(q.idMal).catch(() => null) : null
  const kitsuAsk = kitsuId ? askAddons(byKitsu, streamPath(kind, kitsuId, episode)) : null
  const results = await Promise.all([malAsk, kitsuAsk])
  const versions = results.flatMap((r) => r?.versions ?? [])
  const failed = results.flatMap((r) => r?.failed ?? [])
  const limited = results.flatMap((r) => r?.limited ?? [])
  return { versions: [...versions, ...q.feedVersions], failed, limited, noKitsu: byKitsu.length > 0 && !kitsuId }
}

export interface TitleQuery {
  imdbId: string
  /** nome do filme ou da série, para descartar o que veio trocado */
  name: string
  /** ano de lançamento (filmes) */
  year?: string | null
  /** só nas séries */
  season?: number
  episode?: number
  addons: Addon[]
}

/** Versões de um filme ou de um episódio de série, pelo número do IMDb. */
export async function gatherTitleVersions(q: TitleQuery): Promise<Gathered> {
  const prefix: IdPrefix = 'tt'
  const addons = q.addons.filter((a) => addonServes(a, prefix))
  if (addons.length === 0) return { versions: [], failed: [], noKitsu: false, noAddon: true }
  const { versions, failed, limited } = await askAddons(addons, imdbStreamPath(q.imdbId, q.season, q.episode))
  const { name, season, episode } = q
  const found = versions.filter((v) => matchesTitle(v, q))
  if (season == null || episode == null) return { versions: found, failed, limited, noKitsu: false }
  return {
    versions: found.map((v) => ({ ...v, doubt: titleDoubt([v.title, ...v.details], name, season, episode) })),
    failed,
    limited,
    noKitsu: false,
  }
}

/**
 * Confere se a versão é mesmo deste filme ou episódio. Add-ons de anime às vezes devolvem
 * qualquer coisa para um id do IMDb (ex.: um pacote de Pokémon para "Duna"). Vale o nome, ou o
 * ano no filme (releases dublados vêm com o nome em português), ou o S02E01 no episódio. Um filme em
 * vídeo direto, sem ano no texto, vale: o add-on foi perguntado pelo número, e o nome pode estar traduzido.
 */
export function matchesTitle(
  v: Version,
  q: Pick<TitleQuery, 'name' | 'year' | 'season' | 'episode'>,
): boolean {
  const text = norm([v.title, ...v.details].join(' '))
  const name = norm(q.name)
  if (name.trim() && text.includes(name)) return true
  if (q.season == null || q.episode == null) {
    const year = q.year?.match(/\d{4}/)?.[0]
    if (year && text.includes(` ${year} `)) return true
    return !!v.url && !/ (19|20)\d\d /.test(text)
  }
  return new RegExp(`\\b[st]0?${q.season}\\s?ep?0?${q.episode}\\b|\\b${q.season}x0?${q.episode}\\b`).test(text)
}

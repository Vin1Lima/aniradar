// Junta as versões de um vídeo vindas de todas as fontes: add-ons do Stremio e feed RSS.
import { animeNumbers } from '../api/anizip'
import { kitsuIdFromMal } from '../api/kitsu'
import { addonServes, fetchStreams, imdbStreamPath, malStreamPath, streamPath } from './addons'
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
  /** algum add-on não pôde ser perguntado: falta o número do anime no catálogo que ele usa */
  noKitsu: boolean
  /** nenhum add-on instalado busca este tipo de vídeo */
  noAddon?: boolean
}

const CACHE_MS = 5 * 60 * 1000
const cache = new Map<string, { at: number; promise: Promise<Version[]> }>()

export function clearSourcesCache() {
  cache.clear()
}

/** Resultado de um add-on, guardado por alguns minutos (a lista e o "tocar sozinho" pedem o mesmo). */
function addonVersions(addon: Addon, path: string): Promise<Version[]> {
  const key = `${addon.base}|${path}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  const promise = fetchStreams(addon, path).then((streams) => streams.map(fromAddon))
  cache.set(key, { at: Date.now(), promise })
  promise.catch(() => cache.delete(key))
  return promise
}

/** Acima da 1ª temporada, o TMDB costuma dividir os episódios de outro jeito que o IMDb. */
const TMDB_DOUBT = 'pode ser outro episódio (temporadas do TMDB)'

/** O endereço do vídeo em cada tipo de número; null se este vídeo não tem esse número. */
type PathFor = (prefix: IdPrefix) => Promise<string | null> | string | null

interface Asked {
  versions: Version[]
  /** false: falta o número de que ele precisa, então nem foi perguntado */
  asked: boolean
}

/** Pergunta ao add-on em cada número que ele entende, na ordem, até um deles trazer versões. */
async function askAddon(addon: Addon, order: IdPrefix[], pathFor: PathFor, keep: (v: Version) => boolean): Promise<Asked> {
  let asked = false
  for (const prefix of order) {
    // o MAL só para quem diz que o entende: quase nenhum add-on usa
    if (prefix === 'mal' ? !addon.idPrefixes?.includes('mal') : !addonServes(addon, prefix)) continue
    const path = await pathFor(prefix)
    if (!path) continue
    let all: Version[]
    try {
      all = await addonVersions(addon, path)
    } catch (err) {
      // fora do ar: insistir só somaria as esperas. Se já respondeu a outra pergunta, não é falha
      if (!asked) throw err
      continue
    }
    asked = true
    const versions = all.filter(keep)
    if (versions.length === 0) continue
    const season = prefix === 'tmdb' ? Number(path.match(/:(\d+):\d+$/)?.[1] ?? 0) : 0
    return { asked, versions: season > 1 ? versions.map((v) => ({ ...v, doubt: TMDB_DOUBT })) : versions }
  }
  return { asked, versions: [] }
}

/** Pergunta a todos os add-ons ao mesmo tempo. */
async function askAddons(addons: Addon[], order: IdPrefix[], pathFor: PathFor, keep: (v: Version) => boolean = () => true) {
  const results = await Promise.allSettled(addons.map((a) => askAddon(a, order, pathFor, keep)))
  const versions: Version[] = []
  const failed: string[] = []
  let missing = false
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      if (!addons[i].builtIn) failed.push(addons[i].name)
      return
    }
    versions.push(...r.value.versions)
    if (!r.value.asked) missing = true
  })
  return { versions, failed, missing }
}

/** Primeiro os catálogos de anime, que numeram os episódios como a página; depois os de filmes e séries. */
const ANIME_ORDER: IdPrefix[] = ['mal', 'kitsu', 'tt', 'tmdb']

export async function gatherVersions(q: EpisodeQuery): Promise<Gathered> {
  const { idMal } = q
  const kind = q.movie ? 'movie' : 'series'
  const episode = q.movie ? null : q.episode
  const pathFor: PathFor = async (prefix) => {
    if (idMal == null) return null
    if (prefix === 'mal') return malStreamPath(kind, idMal, episode)
    if (prefix === 'kitsu') {
      const kitsuId = await kitsuIdFromMal(idMal).catch(() => null)
      return kitsuId ? streamPath(kind, kitsuId, episode) : null
    }
    const numbers = await animeNumbers(idMal).catch(() => null)
    const id = prefix === 'tt' ? numbers?.imdbId : numbers?.tmdbId && `tmdb:${numbers.tmdbId}`
    if (!id) return null
    if (episode == null) return imdbStreamPath(id)
    const at = numbers?.episodes.get(episode)
    return at ? imdbStreamPath(id, at.season, at.episode) : null
  }
  const { versions, failed, missing } = await askAddons(q.addons, ANIME_ORDER, pathFor)
  return { versions: [...versions, ...q.feedVersions], failed, noKitsu: missing }
}

const TITLE_ORDER: IdPrefix[] = ['tt', 'tmdb']

/** O add-on busca filmes e séries (pelo IMDb ou pelo TMDB)? */
export const servesTitles = (a: Addon) => TITLE_ORDER.some((p) => addonServes(a, p))

export interface TitleQuery {
  imdbId: string
  /** número no TMDB, para os add-ons que não acham pelo do IMDb */
  tmdbId?: string | null
  /** nome do filme ou da série, para descartar o que veio trocado */
  name: string
  /** ano de lançamento (filmes) */
  year?: string | null
  /** só nas séries */
  season?: number
  episode?: number
  addons: Addon[]
}

/** Versões de um filme ou de um episódio de série, pelo número do IMDb ou do TMDB. */
export async function gatherTitleVersions(q: TitleQuery): Promise<Gathered> {
  const addons = q.addons.filter(servesTitles)
  if (addons.length === 0) return { versions: [], failed: [], noKitsu: false, noAddon: true }
  const { name, season, episode } = q
  const { versions: found, failed } = await askAddons(
    addons,
    TITLE_ORDER,
    (prefix) => {
      const id = prefix === 'tt' ? q.imdbId : q.tmdbId && `tmdb:${q.tmdbId}`
      return id ? imdbStreamPath(id, season, episode) : null
    },
    (v) => matchesTitle(v, q) || saysNoName(v),
  )
  const doubtOf = (v: Version) => v.doubt ?? (saysNoName(v) && !matchesTitle(v, q) ? NO_NAME_DOUBT : undefined)
  if (season == null || episode == null) {
    return { versions: found.map((v) => ({ ...v, doubt: doubtOf(v) })), failed, noKitsu: false }
  }
  return {
    versions: found.map((v) => ({ ...v, doubt: doubtOf(v) ?? titleDoubt([v.title, ...v.details], name, season, episode) })),
    failed,
    noKitsu: false,
  }
}

const NO_NAME_DOUBT = 'o add-on não diz o nome do arquivo'
/** palavras que falam da qualidade ou da origem do vídeo, não do nome */
const QUALITY =
  /(?<![\p{L}\p{N}])(?:\d+(?:[.,]\d+)?\s*[kmgt]i?b(?:ps)?|\d{3,4}p|[248]k|uhd|fhd|full ?hd|hd|sd|cam|web(?:[- ]?(?:dl|rip))?|blu-?ray|b[dr]rip|dvd(?:rip)?|hdtv|remux|hdr(?:10)?|[xh]\.?26[45]|hevc|avc|av1|aac|e?ac3|dts|mp4|mkv|m3u8|hls|leg(?:endado)?|dub(?:lado|bed)?|sub(?:bed)?|dual|[aá]udio|pt-?br|servidor|server|player|op[cç][aã]o|torrent|direct|link|stream)(?![\p{L}\p{N}])/giu

/** O texto só fala de qualidade e tamanho ("💾 1.51 GB"): não dá para dizer que é outro vídeo. */
const saysNoName = (v: Version) => !/\p{L}/u.test([v.title, ...v.details].join(' ').replace(QUALITY, ' '))

/**
 * Confere se a versão é mesmo deste filme ou episódio. Add-ons de anime às vezes devolvem
 * qualquer coisa para um id do IMDb (ex.: um pacote de Pokémon para "Duna"). Vale o nome, ou o
 * ano no filme (releases dublados vêm com o nome em português), ou o S02E01 no episódio.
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
    return !!year && text.includes(` ${year} `)
  }
  return new RegExp(`\\b[st]0?${q.season}\\s?e0?${q.episode}\\b|\\b${q.season}x0?${q.episode}\\b`).test(text)
}

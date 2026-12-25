// Add-ons do Stremio (ex.: Torrentio): o usuário cola o endereço do manifest.json e o app pede
// a eles as versões de cada vídeo: animes pelo número no Kitsu ("kitsu:ID:EPISÓDIO"), filmes e
// séries pelo número no IMDb ("tt123" e "tt123:TEMPORADA:EPISÓDIO").
import { parseSize } from './feed'
import { fetchFeedText, helperOnline } from './helper'
import { buildMagnet } from './magnet'
import { noteWrite } from './account/writes'
import { desktop, isTv } from './desktop'
import { resolutionIn } from './rank'

export interface Addon {
  id: string
  name: string
  manifestUrl: string
  /** endereço base: o manifest sem o "/manifest.json" */
  base: string
  /** de que ids ele entende ("kitsu", "tt"); vazio ou ausente = não disse, pergunta sempre */
  idPrefixes?: string[]
  /** fonte embutida do ViStream: se não estiver ligada, fica quieta em vez de aparecer como falha */
  builtIn?: boolean
}

/** Prefixo dos ids: animes pelo Kitsu (ou pelo MyAnimeList), filmes e séries pelo IMDb. */
export type IdPrefix = 'kitsu' | 'mal' | 'tt'

/** O Torrentio com as fontes padrão: acha filmes, séries e animes. */
export const TORRENTIO_MANIFEST = 'https://torrentio.strem.fun/manifest.json'

/**
 * Add-on da Erai-raws que roda no próprio computador: o app de desktop liga sozinho, e no navegador
 * é o "npm run erai". Entra como fonte dos animes junto com os add-ons que o usuário adicionou.
 */
export const ERAI_ADDON: Addon = {
  id: 'community.erai-raws',
  name: 'Erai-raws',
  manifestUrl: 'http://127.0.0.1:7010/manifest.json',
  base: 'http://127.0.0.1:7010',
  // pelo MAL primeiro: o Kitsu não liga ao MAL vários animes novos, e as páginas da Erai-raws trazem os dois
  idPrefixes: ['mal', 'kitsu'],
  builtIn: true,
}

/**
 * As extensões do celular (app ajudante) estão desligadas por enquanto: o celular usa só as fontes embutidas
 * (pasta fontes/), como o PC e a TV. Para religar, true: a tela de escolher e a busca voltam juntas.
 */
export const EXTENSIONS_ON: boolean = false

/**
 * No celular, as extensões do Aniyomi: rodam num app ajudante à parte (pasta ajudante/) e chegam aqui
 * como mais um add-on. Quieta quando o ajudante não está instalado.
 */
const extensionsAddon = (helperUrl: string): Addon => ({
  id: 'vistream.extensoes',
  name: 'Extensões',
  manifestUrl: `${helperUrl}/ext/manifest.json`,
  base: `${helperUrl}/ext`,
  idPrefixes: ['kitsu'],
  builtIn: true,
})

/**
 * O site Anime Fire (animes dublados e legendados), lido pelo próprio ViStream: ver animefire.ts. Entra na lista
 * de add-ons da pessoa, e assim vai com a conta para o PC e a TV. O endereço não é de internet: só marca a fonte.
 */
export const embedded = (id: string, name: string): Addon => ({
  id: `vistream.${id}`,
  name,
  manifestUrl: `vistream://${id}/manifest.json`,
  base: `vistream://${id}`,
  idPrefixes: ['kitsu'],
})

export const ANIME_FIRE: Addon = embedded('animefire', 'Anime Fire')

/** Fonte embutida (um site lido pelo próprio app, ver a pasta fontes/), e não um servidor de add-on. */
export const isEmbedded = (a: Addon) => a.base.startsWith('vistream://')

export const isErai = (a: Addon) => a.id === ERAI_ADDON.id || a.base.replace('localhost', '127.0.0.1') === ERAI_ADDON.base

/**
 * Add-ons do usuário mais as fontes embutidas. Se ele já adicionou a Erai-raws à mão (a deste
 * computador, ou a do túnel, num celular), vale o endereço dele, buscando pelo MAL como a embutida.
 * Só a embutida deste computador fica quieta quando não responde: a adicionada avisa.
 */
export function withBuiltInAddons(list: Addon[], extensions = EXTENSIONS_ON): Addon[] {
  const app = desktop()
  const all = withErai(list)
  return extensions && app?.platform === 'android' && app.helperUrl ? [...all, extensionsAddon(app.helperUrl)] : all
}

function withErai(list: Addon[]): Addon[] {
  // na TV não há add-on rodando no próprio aparelho: esperar por ele só atrasa
  if (isTv()) list = list.filter((a) => a.base.replace('localhost', '127.0.0.1') !== ERAI_ADDON.base)
  else if (!list.some(isErai)) return [...list, ERAI_ADDON]
  return list.map((a) =>
    isErai(a)
      ? { ...a, name: ERAI_ADDON.name, idPrefixes: ERAI_ADDON.idPrefixes, ...(a.base === ERAI_ADDON.base ? { builtIn: true } : {}) }
      : a,
  )
}

export function addonServes(addon: Addon, prefix: IdPrefix): boolean {
  return !addon.idPrefixes?.length || addon.idPrefixes.includes(prefix)
}

export interface AddonStream {
  /** nome do add-on que trouxe */
  addon: string
  /** primeira linha do título do add-on (normalmente o nome do lançamento) */
  title: string
  /** o resto do texto do add-on (arquivo, seeds, tamanho, idiomas) */
  details: string[]
  magnet?: string
  /** arquivo do torrent que é o episódio (em pacotes com a temporada inteira) */
  fileIdx?: number
  /** vídeo direto por http (add-ons com debrid) */
  url?: string
  seeders?: number
  size?: number
  /** qualidade dita só no nome da fonte ou do arquivo, quando o texto não diz */
  resolution?: number
  /** como o player tem de se apresentar ao servidor do vídeo (os do Blogger só atendem quem pediu o endereço) */
  ua?: string
  /** de que página o player diz que veio: alguns servidores só entregam o vídeo assim */
  referer?: string
  /** é uma lista de pedaços (HLS) cujo endereço não termina em .m3u8: o player do Android precisa ser avisado */
  hls?: boolean
}

/** O add-on recusou por excesso de pedidos: insistir só prolonga o bloqueio. */
export class AddonLimitError extends Error {
  constructor() {
    super('O add-on recebeu pedidos demais e bloqueou por um tempo. Tente mais tarde.')
  }
}

export const ADDONS_KEY = 'aniradar:addons:v1'
const TIMEOUT_MS = 15_000

export function normalizeManifestUrl(text: string): string {
  let url = text.trim()
  if (/^stremio:\/\//i.test(url)) url = `https://${url.slice('stremio://'.length)}`
  let u: URL
  try {
    u = new URL(url)
  } catch {
    throw new Error('Cole o endereço do manifest.json do add-on (https://…/manifest.json).')
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error('Cole o endereço do manifest.json do add-on (https://…/manifest.json).')
  }
  if (!/\/manifest\.json$/i.test(u.pathname)) u.pathname = `${u.pathname.replace(/\/+$/, '')}/manifest.json`
  return u.href
}

function asList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

/** Confere se o add-on entrega vídeos pelo Kitsu (animes) ou pelo IMDb (filmes e séries). */
export function parseManifest(data: unknown, manifestUrl: string): Addon {
  if (!data || typeof data !== 'object') throw new Error('Esse endereço não é de um add-on do Stremio.')
  const m = data as Record<string, unknown>
  if (typeof m.id !== 'string' || !Array.isArray(m.resources)) {
    throw new Error('Esse endereço não é de um add-on do Stremio.')
  }
  const name = typeof m.name === 'string' && m.name.trim() ? m.name.trim() : m.id
  const stream = (m.resources as unknown[]).find(
    (r) => r === 'stream' || (!!r && typeof r === 'object' && (r as { name?: unknown }).name === 'stream'),
  )
  if (!stream) throw new Error(`O add-on ${name} não entrega vídeos (só catálogo, legendas ou metadados).`)
  const res = typeof stream === 'object' ? (stream as Record<string, unknown>) : {}
  const types = asList(res.types ?? m.types)
  const rawPrefixes = res.idPrefixes ?? m.idPrefixes
  const known = asList(rawPrefixes).filter((p): p is IdPrefix => p === 'kitsu' || p === 'mal' || p === 'tt')
  const usable = rawPrefixes === undefined || known.length > 0
  if (!usable || !types.some((t) => t === 'series' || t === 'anime' || t === 'movie')) {
    throw new Error(`O add-on ${name} não busca pelo Kitsu nem pelo IMDb, então o ViStream não consegue usá-lo.`)
  }
  const addon: Addon = { id: m.id, name, manifestUrl, base: manifestUrl.replace(/\/manifest\.json$/i, '') }
  if (known.length) addon.idPrefixes = known
  return addon
}

/** Busca texto de outro site: direto e, se o site bloquear, pelo ajudante. */
async function fetchText(url: string): Promise<string> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.ok) return await res.text()
    if (res.status === 429) throw new AddonLimitError()
    throw new Error(`erro ${res.status}`)
  } catch (err) {
    if (err instanceof AddonLimitError || !(await helperOnline())) throw err
    try {
      return await fetchFeedText(url)
    } catch (again) {
      // o ajudante só repassa o número da resposta no texto do erro
      throw again instanceof Error && /respondeu (com erro )?429\b/.test(again.message) ? new AddonLimitError() : again
    }
  }
}

export async function fetchJson(url: string): Promise<unknown> {
  const text = await fetchText(url)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('O add-on respondeu algo que não é JSON.')
  }
}

export async function fetchManifest(text: string): Promise<Addon> {
  const url = normalizeManifestUrl(text)
  let data: unknown
  try {
    data = await fetchJson(url)
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    throw new Error(msg.startsWith('O add-on') ? msg : 'Não consegui abrir esse endereço.')
  }
  return parseManifest(data, url)
}

/** "series/kitsu:46474:2" ou "movie/kitsu:46474" */
export function streamPath(kind: 'series' | 'movie', kitsuId: string, episode: number | null): string {
  return kind === 'movie' || episode == null ? `movie/kitsu:${kitsuId}` : `series/kitsu:${kitsuId}:${episode}`
}

/** "series/mal:61967:2" ou "movie/mal:61967" */
export function malStreamPath(kind: 'series' | 'movie', idMal: number, episode: number | null): string {
  return kind === 'movie' || episode == null ? `movie/mal:${idMal}` : `series/mal:${idMal}:${episode}`
}

/** "movie/tt0111161" ou "series/tt0903747:1:3" */
export function imdbStreamPath(imdbId: string, season?: number, episode?: number): string {
  return season != null && episode != null ? `series/${imdbId}:${season}:${episode}` : `movie/${imdbId}`
}

export function parseStreams(data: unknown, addon: string): AddonStream[] {
  const list = (data as { streams?: unknown } | null)?.streams
  if (!Array.isArray(list)) return []
  return list.flatMap((s): AddonStream[] => {
    if (!s || typeof s !== 'object') return []
    const r = s as Record<string, unknown>
    const text = [r.title, r.description, r.name].find((v) => typeof v === 'string' && v.trim()) as string | undefined
    const lines = (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
    const hints = (r.behaviorHints ?? {}) as Record<string, unknown>
    const filename = typeof hints.filename === 'string' ? hints.filename : undefined
    const all = lines.join(' ')
    const seeds = all.match(/👤\s*(\d+)/)
    const size = all.match(/💾\s*([\d.,]+\s*[KMGT]i?B)/i)
    const base: AddonStream = {
      addon,
      title: lines[0] ?? filename ?? 'Sem título',
      details: lines.slice(1),
    }
    if (resolutionIn(all) === null) {
      const resolution = resolutionIn([r.name, filename].filter((x) => typeof x === 'string').join(' '))
      if (resolution) base.resolution = resolution
    }
    if (seeds) base.seeders = Number(seeds[1])
    if (size) {
      const n = parseSize(size[1])
      if (n !== undefined) base.size = n
    }
    if (typeof r.infoHash === 'string' && /^[0-9a-f]{40}$/i.test(r.infoHash)) {
      const trackers = asList(r.sources)
        .filter((x) => x.startsWith('tracker:'))
        .map((x) => x.slice('tracker:'.length))
      base.magnet = buildMagnet(r.infoHash, filename ?? lines[0], trackers)
      if (typeof r.fileIdx === 'number' && r.fileIdx >= 0) base.fileIdx = r.fileIdx
      return [base]
    }
    if (typeof r.url === 'string' && /^https?:\/\//i.test(r.url)) return [{ ...base, url: r.url }]
    return []
  })
}

export async function fetchStreams(addon: Addon, path: string): Promise<AddonStream[]> {
  const data = await fetchJson(`${addon.base}/stream/${path}.json`)
  const streams = parseStreams(data, addon.name)
  if (streams.length === 0 && saysLimit(data)) throw new AddonLimitError()
  return streams
}

/** Alguns add-ons respondem "certo" com um aviso no lugar dos vídeos ("⏳ Muitas Requisições"). */
function saysLimit(data: unknown): boolean {
  const list = (data as { streams?: unknown } | null)?.streams
  return (
    Array.isArray(list) &&
    list.some((s) => /muitas requisi[cç][oõ]es|too many requests|rate limit/i.test(`${s?.name ?? ''} ${s?.title ?? ''} ${s?.description ?? ''}`))
  )
}

function isAddon(v: unknown): v is Addon {
  const a = v as Record<string, unknown> | null
  return (
    !!a &&
    typeof a.id === 'string' &&
    typeof a.name === 'string' &&
    typeof a.base === 'string' &&
    typeof a.manifestUrl === 'string' &&
    (a.idPrefixes === undefined || (Array.isArray(a.idPrefixes) && a.idPrefixes.every((p) => typeof p === 'string')))
  )
}

export function loadAddons(storage: Storage): Addon[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(ADDONS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isAddon) : []
  } catch {
    return []
  }
}

function save(storage: Storage, list: Addon[]): Addon[] {
  try {
    storage.setItem(ADDONS_KEY, JSON.stringify(list))
    noteWrite(ADDONS_KEY)
  } catch {
    // armazenamento bloqueado: vale só para esta visita
  }
  return list
}

export function addAddon(storage: Storage, addon: Addon): Addon[] {
  return save(storage, [...loadAddons(storage).filter((a) => a.manifestUrl !== addon.manifestUrl), addon])
}

export function removeAddon(storage: Storage, manifestUrl: string): Addon[] {
  return save(storage, loadAddons(storage).filter((a) => a.manifestUrl !== manifestUrl))
}

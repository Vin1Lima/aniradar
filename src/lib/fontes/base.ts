// O que as fontes embutidas (sites de anime lidos pelo próprio ViStream) têm em comum: como pedir as páginas,
// como saber se o anime do site é o pedido, em que episódio cair e como ler um vídeo do Blogger.
// Cada site fica num arquivo desta pasta e entrega o mesmo que um add-on: "series/kitsu:ID:EP" -> vídeos.
import { kitsuAnime } from '../../api/kitsu'
import type { KitsuAnime } from '../../api/kitsu'
import type { Addon, AddonStream } from '../addons'
import { fetchFeedText } from '../helper'

/**
 * Como o app se apresenta aos sites e, quando o vídeo exige, como o player se apresenta ao servidor do vídeo.
 * O Blogger assina o endereço do vídeo com a identificação de quem pediu: o player tem de usar a mesma.
 */
export const PLAYER_UA = 'ViStream'

export interface SiteDeps {
  /** uma página como texto, sempre pelo ajudante (o navegador barraria) e apresentando-se como PLAYER_UA */
  getText: (url: string, opts?: { referer?: string }) => Promise<string>
  getJson: (url: string) => Promise<unknown>
  anime: (kitsuId: string) => Promise<KitsuAnime>
}

const getText = (url: string, opts: { referer?: string } = {}) => fetchFeedText(url, { ua: PLAYER_UA, ...opts })

export const siteDeps: SiteDeps = {
  getText,
  getJson: async (url) => JSON.parse(await getText(url)) as unknown,
  // só na hora do pedido: quem importa este arquivo não precisa já ter o Kitsu à mão (testes de outras telas)
  anime: (id) => kitsuAnime(id),
}

/** Uma fonte embutida: o add-on que a representa na lista da pessoa e como achar os vídeos. */
export interface Fonte {
  addon: Addon
  /** uma linha para a tela de adicionar */
  about: string
  /**
   * false: não vale na TV. O site só responde a um pedido que diga de que página veio, e o serviço da TV não
   * manda isso; ensiná-lo mudaria a parte do app que a TV não atualiza sozinha (exigiria reinstalar).
   */
  tv?: boolean
  streams: (path: string, deps?: SiteDeps) => Promise<AddonStream[]>
}

export interface Ask {
  movie: boolean
  /** o episódio pedido (1 no filme) */
  number: number
  kitsuId: string
}

const PATH = /^(series|movie)\/kitsu:(\d+)(?::(\d+))?$/

export function parseAsk(path: string): Ask | null {
  const m = PATH.exec(path)
  return m ? { movie: m[1] === 'movie', kitsuId: m[2], number: m[3] ? Number(m[3]) : 1 } : null
}

export interface TitleKey {
  /** o nome sem temporada, áudio nem pontuação */
  base: string
  /** a temporada dita no nome ("2nd Season", "2ª Temporada", "… 2", "… II"); 1 quando não diz */
  season: number
  dub: boolean
}

const ROMAN: Record<string, number> = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6 }
/** as formas de dizer a temporada; o número fica no grupo 1 */
const SEASON = [
  /\b(\d+)(?:st|nd|rd|th)\s+season\b/,
  /\bseason\s+(\d+)\b/,
  /\b(\d+)\s*[ªa]?\s*temporada\b/,
  /\btemporada\s+(\d+)\b/,
]

const lower = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')

/**
 * O nome de um anime reduzido ao que dá para comparar entre o Kitsu e os sites: "Jujutsu Kaisen 2nd Season",
 * "Jujutsu Kaisen 2" e "Jujutsu Kaisen 2 Dublado – Todos os Episódios" são o mesmo anime e a mesma temporada.
 */
export function titleKey(title: string): TitleKey {
  let text = lower(title)
  const dub = /\b(dublado|dub)\b/.test(text)
  text = text.replace(/\b(dublado|legendado|dub|leg|todos os episodios|online)\b/g, ' ')
  let season = 1
  const said = SEASON.map((re) => re.exec(text)).find(Boolean)
  if (said) {
    season = Number(said[1]) || 1
    text = text.replace(said[0], ' ')
  }
  let words = text.replace(/[^a-z0-9]+/g, ' ').trim()
  // "… 2" e "… II" no fim: só de 2 a 9, para não comer o número de "Mob Psycho 100" nem o 0 de "Jujutsu Kaisen 0"
  const tail = said ? null : /^(.*\S)\s+(?:([2-9])|(ii|iii|iv|v|vi))$/.exec(words)
  if (tail) {
    season = tail[2] ? Number(tail[2]) : ROMAN[tail[3]]
    words = tail[1]
  }
  return { base: words.replace(/ /g, ''), season, dub }
}

/** O nome sem a marca de temporada nem de áudio, para buscar no site ("Jujutsu Kaisen 2nd Season" -> "Jujutsu Kaisen"). */
export function seasonless(title: string): string {
  let text = title
  for (const re of [/\b\d+(?:st|nd|rd|th)\s+season\b/i, /\bseason\s+\d+\b/i, /\b\d+\s*[ªa]?\s*temporada\b/i, /\btemporada\s+\d+\b/i]) {
    text = text.replace(re, ' ')
  }
  return text
    .replace(/[\s:–-]+(?:[2-9]|ii|iii|iv|v|vi)\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s:–-]+$/, '')
    .trim()
}

export interface SiteSearch<T> {
  /** procura no site por um nome */
  search: (name: string) => Promise<T[]>
  /** os nomes que o site dá a um resultado (o principal e os alternativos) */
  names: (item: T) => string[]
}

export interface Found<T> {
  /** as páginas do anime no site: a legendada e a dublada podem ser páginas diferentes */
  items: { item: T; dub: boolean }[]
  /** episódios das temporadas anteriores: o site junta tudo na página da primeira, e a conta é corrida */
  before: number
}

/** quantas temporadas para trás a conta volta */
const MAX_SEASONS = 8
/** quantas páginas do mesmo anime são abertas (dublada, legendada e uma de sobra) */
const MAX_ITEMS = 3

function matching<T>(found: T[], names: string[], site: SiteSearch<T>): { item: T; dub: boolean }[] {
  const wanted = names.map(titleKey).filter((k) => k.base)
  const seen = new Set<T>()
  const out: { item: T; dub: boolean }[] = []
  for (const item of found) {
    const keys = site.names(item).map(titleKey)
    const hit = keys.find((k) => wanted.some((w) => w.base === k.base && w.season === k.season))
    if (!hit || seen.has(item)) continue
    seen.add(item)
    // a página diz "Dublado" no nome principal, não nos alternativos
    out.push({ item, dub: keys[0]?.dub ?? hit.dub })
  }
  return out.slice(0, MAX_ITEMS)
}

async function lookFor<T>(names: string[], site: SiteSearch<T>): Promise<{ item: T; dub: boolean }[]> {
  // o nome sem a temporada acha "Jujutsu Kaisen 2" quando o Kitsu escreve "Jujutsu Kaisen 2nd Season"
  const queries = [...new Set(names.flatMap((n) => [seasonless(n), n]).filter(Boolean))].slice(0, 3)
  for (const q of queries) {
    const hit = matching(await site.search(q), names, site)
    if (hit.length) return hit
  }
  return []
}

/**
 * O anime pedido no site. Primeiro pelo próprio nome (o site tem uma página para esta temporada); sem achar,
 * volta pelas temporadas anteriores somando os episódios delas: há sites que juntam tudo na página da primeira.
 */
export async function findOnSite<T>(wanted: KitsuAnime, movie: boolean, deps: Pick<SiteDeps, 'anime'>, site: SiteSearch<T>): Promise<Found<T> | null> {
  const own = await lookFor(wanted.titles, site)
  if (own.length) return { items: own, before: 0 }
  let before = 0
  for (let node = wanted, i = 0; !movie && node.prequel && i < MAX_SEASONS; i++) {
    node = await deps.anime(node.prequel)
    // um filme no meio da história não entra na conta dos episódios nem é a página da série
    if (!node.tv) continue
    if (node.episodes == null) return null
    before += node.episodes
    const items = await lookFor(node.titles, site)
    if (items.length) return { items, before }
  }
  return null
}

export interface Numbered {
  /** a temporada do jeito do site; null quando ele não reparte */
  season: number | null
  number: number
}

/**
 * O episódio pedido numa página do site. `count` é o número corrido (o pedido mais os das temporadas anteriores,
 * quando a página é a da primeira). Site que recomeça a contagem em cada temporada: vale a posição na lista inteira;
 * site que conta corrido (One Piece 1 a 1180): vale o próprio número.
 */
export function pickNumbered<E extends Numbered>(episodes: E[], count: number, before: number, movie: boolean): E | null {
  if (movie) return episodes.length === 1 ? episodes[0] : (episodes.find((e) => e.number === 1) ?? null)
  const sorted = [...episodes].sort((a, b) => (a.season ?? 1) - (b.season ?? 1) || a.number - b.number)
  const restarts = new Set(sorted.map((e) => e.number)).size < sorted.length
  if (!restarts) return sorted.find((e) => e.number === count) ?? null
  // sem temporadas anteriores na conta, é o episódio da primeira temporada da página
  if (before === 0) return sorted.find((e) => e.number === count) ?? null
  const whole = sorted.filter((e) => Number.isInteger(e.number) && e.number > 0)
  return whole[count - 1] ?? null
}

export interface DirectVideo {
  url: string
  /** altura da imagem (360, 720…) */
  height: number
}

const ITAG: Record<number, number> = { 18: 360, 22: 720, 37: 1080, 59: 480 }

const unescapeHtml = (text: string) =>
  text.replace(/&(quot|amp|lt|gt|#39|#x27);/g, (_, e: string) => ({ quot: '"', amp: '&', lt: '<', gt: '>', '#39': "'", '#x27': "'" })[e] ?? '')

/** Os vídeos que a página de um vídeo do Blogger traz (em data-p). Vídeo removido: lista vazia. */
export function parseBlogger(page: string): DirectVideo[] {
  const m = /<c-wiz[^>]*\sdata-p="([^"]*)"/.exec(page)
  if (!m) return []
  try {
    // o começo "%.@." é o jeito do Google de abrir a lista
    const data = JSON.parse(`[${unescapeHtml(m[1]).replace(/^%\.@\./, '')}`) as unknown[]
    const streams = (data[7] as unknown[] | undefined)?.[2]
    if (!Array.isArray(streams)) return []
    return streams
      .flatMap((s): DirectVideo[] => {
        const [url, tags] = s as [unknown, unknown]
        const itag = Array.isArray(tags) ? Number(tags[0]) : NaN
        return typeof url === 'string' && /^https:\/\//.test(url) ? [{ url, height: ITAG[itag] ?? 0 }] : []
      })
      .sort((a, b) => b.height - a.height)
  } catch {
    return []
  }
}

const BLOGGER = /^https:\/\/www\.blogger\.com\/video\.g\?token=[\w-]+/

/** O endereço de um vídeo do Blogger dentro de um texto (iframe, JSON), já sem "&amp;". */
export function bloggerUrl(text: string): string | null {
  return /https:\/\/www\.blogger\.com\/video\.g\?token=[\w-]+/.exec(text.replace(/\\\//g, '/'))?.[0] ?? null
}

/**
 * Os endereços diretos de um vídeo do Blogger. Quem pede a página tem de ser "o mesmo" que vai tocar:
 * o endereço sai assinado com a identificação (e o IP) de quem pediu, e por isso o vídeo vai com `ua`.
 */
export async function bloggerVideos(url: string, deps: Pick<SiteDeps, 'getText'>): Promise<DirectVideo[]> {
  return BLOGGER.test(url) ? parseBlogger(await deps.getText(url)) : []
}

/** Uma versão do jeito que a lista mostra: "Nome - Episódio N" e, embaixo, o áudio e a qualidade. */
export function version(
  fonte: string,
  ask: Ask,
  name: string,
  o: { url: string; dub: boolean; height?: number; note?: string; ua?: string; referer?: string; hls?: boolean },
): AddonStream {
  const audio = o.dub ? 'Dublado' : 'Legendado'
  return {
    addon: fonte,
    title: ask.movie ? name : `${name} - Episódio ${ask.number}`,
    details: [o.height ? `${audio} · ${o.height}p` : audio, ...(o.note ? [o.note] : [])],
    url: o.url,
    ...(o.height ? { resolution: o.height } : {}),
    ...(o.ua ? { ua: o.ua } : {}),
    ...(o.referer ? { referer: o.referer } : {}),
    ...(o.hls ? { hls: true } : {}),
  }
}

/** Uma fonte que falha (site fora do ar, página que mudou) não derruba as outras páginas do mesmo anime. */
export async function quiet<T>(work: Promise<T[]>): Promise<T[]> {
  try {
    return await work
  } catch {
    return []
  }
}

// Leitura das páginas e feeds da Erai-raws. Só funções puras: recebem texto e devolvem dados,
// para dar para testar sem rede.
import { createHash } from 'node:crypto'

export const BASE = 'https://www.erai-raws.info'

export interface AnimeEntry {
  slug: string
  url: string
  lastmod?: string
}

export interface AnimeInfo {
  slug: string
  name: string
  poster?: string
  description?: string
  kitsuId?: string
  /** algumas páginas ligam ao Kitsu pelo nome (kitsu.app/anime/one-piece) em vez do número */
  kitsuSlug?: string
  malId?: string
  anilistId?: string
  anidbId?: string
  /** slugs de outros animes da mesma franquia */
  related: string[]
}

export interface Release {
  /** nome do lançamento: "[Erai-raws] Black Clover 2nd Season - 01 [1080p ...]" */
  title: string
  infoHash: string
  trackers: string[]
  size?: number
  /** episódio; null quando o nome não traz número (filmes, especiais) */
  episode: number | null
  /** último episódio de um pacote ("01 ~ 12") */
  episodeEnd?: number
  resolution?: string
  subtitles?: string
  date?: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
      return Number.isFinite(n) ? String.fromCodePoint(n) : all
    }
    return ENTITIES[code.toLowerCase()] ?? all
  })
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim()
}

function cdata(text: string): string {
  const m = text.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/)
  return (m ? m[1] : decodeEntities(text)).trim()
}

/** Endereços dos animes no sitemap do WordPress (wp-sitemap-posts-anime_list-N.xml). */
export function parseSitemap(xml: string): AnimeEntry[] {
  const out: AnimeEntry[] = []
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim()
    const slug = loc?.match(/\/anime-list\/([^/?#]+)\/?$/)?.[1]
    if (!loc || !slug) continue
    const lastmod = m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.trim()
    out.push(lastmod ? { slug, url: loc, lastmod } : { slug, url: loc })
  }
  return out
}

/** "black-clover-2nd-season" → "Black Clover 2nd Season" (nome provisório até ler a página) */
export function nameFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  const v = m?.[1] ?? m?.[2] ?? m?.[3]
  return v === undefined ? undefined : decodeEntities(v)
}

/** Página pública de um anime: nome, capa, sinopse e os números dele no Kitsu, MAL, AniList e AniDB. */
export function parseAnimePage(html: string, slug: string): AnimeInfo {
  const h1 = html.match(/<h1[^>]*class=["']?[^>]*entry-title[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
  const ogTitle = html.match(/<meta[^>]+property=["']?og:title["']?[^>]*>/i)?.[0]
  const name =
    (h1 && stripTags(h1)) ||
    (ogTitle && attr(ogTitle, 'content')?.replace(/\s+[–-]\s+Erai-raws\s*$/i, '').trim()) ||
    nameFromSlug(slug)

  const posterBlock = html.match(/class=["']?entry-content-poster[^>]*>([\s\S]*?)<\/div>/i)?.[1]
  const posterTag = posterBlock?.match(/<img[^>]*>/i)?.[0]
  const ogImage = html.match(/<meta[^>]+property=["']?og:image["']?[^>]*>/i)?.[0]
  const poster = (posterTag && (attr(posterTag, 'data-src') ?? attr(posterTag, 'src'))) || (ogImage && attr(ogImage, 'content'))

  const story = html.match(/class=["']?entry-content-story[^>]*>([\s\S]*?)<\/div>/i)?.[1]
  const description = story ? stripTags(story) : undefined

  const info: AnimeInfo = { slug, name, related: [] }
  if (poster) info.poster = poster.replace(/\?x\d+$/, '')
  if (description) info.description = description

  const kitsuRef = html.match(/kitsu\.(?:app|io)\/anime\/([\w-]+)/i)?.[1]
  const kitsu = kitsuRef && /^\d+$/.test(kitsuRef) ? kitsuRef : undefined
  if (kitsuRef && !kitsu) info.kitsuSlug = kitsuRef.toLowerCase()
  const mal = html.match(/myanimelist\.net\/anime\/(\d+)/i)?.[1]
  const anilist = html.match(/anilist\.co\/anime\/(\d+)/i)?.[1]
  const anidb = html.match(/anidb\.net\/(?:anime\/|a)(\d+)/i)?.[1]
  if (kitsu) info.kitsuId = kitsu
  if (mal) info.malId = mal
  if (anilist) info.anilistId = anilist
  if (anidb) info.anidbId = anidb

  const relatedBlock = html.match(/class=["']?entry-content-related[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? ''
  for (const m of relatedBlock.matchAll(/\/anime-list\/([^/"'\s>]+)\/?/g)) {
    if (m[1] !== slug && !info.related.includes(m[1])) info.related.push(m[1])
  }
  return info
}

/** Diz se a página veio sem o conteúdo de membros ("Log in to see the content of the website"). */
export function isLoggedOutPage(html: string): boolean {
  // a classe load_more_links_log também está no CSS de toda página: só vale o link em si
  return /<a\b[^>]*load_more_links_log[^>]*>|to see the content of the website/i.test(html)
}

/** Link do feed RSS com o token da conta, se a página (logada) mostrar um. */
export function findFeedLink(html: string): string | undefined {
  for (const m of html.matchAll(/(?:href|value|data-[\w-]+)\s*=\s*["']?([^"'\s>]*feed[^"'\s>]*[?&](?:amp;)?token=[\w-]{6,}[^"'\s>]*)/gi)) {
    const url = decodeEntities(m[1])
    if (/^https?:\/\//i.test(url)) return url
    if (url.startsWith('/')) return `${BASE}${url}`
  }
  return undefined
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function base32ToHex(text: string): string | undefined {
  let bits = ''
  for (const ch of text.toLowerCase()) {
    const v = BASE32.indexOf(ch)
    if (v < 0) return undefined
    bits += v.toString(2).padStart(5, '0')
  }
  let hex = ''
  for (let i = 0; i + 4 <= bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
  return hex.length >= 40 ? hex.slice(0, 40) : undefined
}

/** Hash de 40 dígitos em hexadecimal, aceitando também o formato base32 de alguns magnets. */
export function normalizeInfoHash(text: string): string | undefined {
  const t = text.trim()
  if (/^[0-9a-f]{40}$/i.test(t)) return t.toLowerCase()
  if (/^[a-z2-7]{32}$/i.test(t)) return base32ToHex(t)
  return undefined
}

export interface Magnet {
  infoHash: string
  name?: string
  trackers: string[]
}

export function parseMagnet(uri: string): Magnet | null {
  const text = decodeEntities(uri.trim())
  if (!/^magnet:\?/i.test(text)) return null
  const params = new URLSearchParams(text.slice(text.indexOf('?') + 1))
  const xt = params.getAll('xt').find((x) => /^urn:btih:/i.test(x))
  const infoHash = xt && normalizeInfoHash(xt.slice('urn:btih:'.length))
  if (!infoHash) return null
  const magnet: Magnet = { infoHash, trackers: params.getAll('tr').filter(Boolean) }
  const name = params.get('dn')?.trim()
  if (name) magnet.name = name
  return magnet
}

/**
 * Número do episódio no nome do lançamento:
 * "[Erai-raws] Black Clover 2nd Season - 01 [1080p]" → 1;
 * "... - 05v2 [720p]" → 5; "... - 01 ~ 12 [1080p]" → 1 até 12; filmes → null.
 */
export function parseEpisode(title: string): { episode: number | null; episodeEnd?: number } {
  const clean = title.replace(/^\s*\[[^\]]*\]\s*/, '')
  const all = [...clean.matchAll(/\s[-–]\s(\d{1,4}(?:\.\d)?)(?:v\d+)?(?:\s*(?:~|-|–)\s*(\d{1,4})(?:v\d+)?)?(?=\s|\[|\(|$)/g)]
  const m = all.at(-1)
  if (!m) return { episode: null }
  const episode = Number(m[1])
  if (m[2]) {
    const end = Number(m[2])
    if (end > episode) return { episode, episodeEnd: end }
  }
  return { episode }
}

export function parseResolution(title: string): string | undefined {
  const m = title.match(/\b(2160|1080|720|540|480|360)p\b/i) ?? title.match(/\b(4K)\b/i)
  if (!m) return undefined
  return m[1].toUpperCase() === '4K' ? '2160p' : `${m[1]}p`
}

/** "1.4 GiB", "700 MB", "1,4 GB" → bytes */
export function parseSize(text: string): number | undefined {
  const m = text.trim().match(/^([\d.,]+)\s*([KMGT])i?B$/i)
  if (!m) {
    return /^\d+$/.test(text.trim()) ? Number(text.trim()) : undefined
  }
  const n = Number(m[1].replace(',', '.'))
  if (!Number.isFinite(n)) return undefined
  const pow = 'KMGT'.indexOf(m[2].toUpperCase()) + 1
  return Math.round(n * 1024 ** pow)
}

export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i >= 3 ? 2 : 0)} ${units[i]}`
}

function release(title: string, infoHash: string, trackers: string[]): Release {
  const r: Release = { title, infoHash, trackers, ...parseEpisode(title) }
  const res = parseResolution(title)
  if (res) r.resolution = res
  return r
}

function tagText(item: string, names: string[]): string | undefined {
  for (const name of names) {
    const m = item.match(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i'))
    if (m) {
      const v = cdata(m[1])
      if (v) return v
    }
  }
  return undefined
}

/**
 * Itens de um feed RSS da Erai-raws. Aceita o link como magnet ou como .torrent; o hash vem do
 * magnet ou de um campo próprio (erai:infohash). Itens só com .torrent ficam em `torrentOnly`
 * para o servidor baixar o arquivo e calcular o hash.
 */
export function parseFeed(xml: string): { releases: Release[]; torrentOnly: { title: string; url: string; size?: number; date?: string }[] } {
  const releases: Release[] = []
  const torrentOnly: { title: string; url: string; size?: number; date?: string }[] = []
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const item = m[1]
    const rawTitle = tagText(item, ['title'])
    const link = tagText(item, ['link']) ?? ''
    const enclosure = item.match(/<enclosure[^>]*>/i)?.[0]
    const encUrl = enclosure ? attr(enclosure, 'url') : undefined
    const magnetText = [link, encUrl ?? '', item].map((t) => t.match(/magnet:\?[^"'<\s\]]+/i)?.[0]).find(Boolean)
    const magnet = magnetText ? parseMagnet(magnetText) : null
    const hashField = tagText(item, ['infohash', 'infoHash', 'hash'])
    const infoHash = magnet?.infoHash ?? (hashField ? normalizeInfoHash(hashField) : undefined)
    // o nome do arquivo no magnet ("[Erai-raws] ... .mkv") é o mesmo da página; o título do feed
    // começa com "[Magnet]"/"[Torrent]" e traz as legendas, que já vão em `subtitles`
    const cleanTitle = rawTitle?.replace(/^\s*\[(?:magnet|torrent)\]\s*/i, '')
    const title = magnet?.name && /\[Erai-raws\]/i.test(magnet.name) ? magnet.name : cleanTitle ?? magnet?.name
    if (!title) continue

    const sizeText = tagText(item, ['size', 'contentLength'])
    const size = (sizeText ? parseSize(sizeText) : undefined) ?? (enclosure ? Number(attr(enclosure, 'length')) || undefined : undefined)
    const date = tagText(item, ['pubDate', 'date'])

    if (!infoHash) {
      const url = [link, encUrl].find((u) => u && /^https?:\/\//i.test(u))
      if (url) torrentOnly.push({ title, url, ...(size ? { size } : {}), ...(date ? { date } : {}) })
      continue
    }
    const r = release(title, infoHash, magnet?.trackers ?? [])
    if (size) r.size = size
    if (date) r.date = date
    const subs = tagText(item, ['subtitles', 'subs'])
    if (subs) r.subtitles = subs.replace(/\]\[/g, ', ').replace(/[[\]]/g, '')
    releases.push(r)
  }
  return { releases, torrentOnly }
}

/** Texto da linha da tabela antes de um link (o nome do lançamento, quando o link não traz). */
function rowTextBefore(html: string, index: number): string {
  let before = html.slice(Math.max(0, index - 2000), index)
  // o índice cai dentro da tag do link: tira o pedaço "<a "
  const open = before.lastIndexOf('<')
  if (open > before.lastIndexOf('>')) before = before.slice(0, open)
  const row = before.slice(Math.max(0, before.lastIndexOf('<tr')))
  return decodeEntities(row.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

/** Links de .torrent da página logada (para quando um lançamento não tiver magnet). */
export function parseTorrentLinks(html: string): { title: string; url: string }[] {
  const out: { title: string; url: string }[] = []
  const seen = new Set<string>()
  for (const m of html.matchAll(/href\s*=\s*["']?([^"'\s>]+\.torrent(?:\?[^"'\s>]*)?)["'\s>]/gi)) {
    let url = decodeEntities(m[1])
    if (url.startsWith('/')) url = `${BASE}${url}`
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue
    seen.add(url)
    const row = rowTextBefore(html, m.index)
    const file = decodeURIComponent(url.split('/').pop()!.replace(/\?.*$/, '').replace(/\.torrent$/i, ''))
    out.push({ title: /\[Erai-raws\]/i.test(row) ? row : file, url })
  }
  return out
}

/** Magnets da página do anime vista por um membro logado (a tabela de lançamentos). */
export function parsePageReleases(html: string): Release[] {
  const seen = new Set<string>()
  const out: Release[] = []
  for (const m of html.matchAll(/href\s*=\s*["']?(magnet:\?[^"'\s>]+)/gi)) {
    const magnet = parseMagnet(m[1])
    if (!magnet || seen.has(magnet.infoHash)) continue
    seen.add(magnet.infoHash)
    // sem "dn" no magnet, usa o texto da linha da tabela em volta do link
    let title = magnet.name
    if (!title) {
      title = rowTextBefore(html, m.index) || magnet.infoHash
    }
    out.push(release(title, magnet.infoHash, magnet.trackers))
  }
  return out
}

/** Hash de um arquivo .torrent: SHA-1 do dicionário "info" como está no arquivo. */
export function torrentInfoHash(buf: Uint8Array): string {
  let i = 0
  const fail = (): never => {
    throw new Error('Arquivo .torrent inválido.')
  }
  const readString = (): Uint8Array => {
    const colon = buf.indexOf(0x3a, i)
    if (colon < 0) fail()
    const len = Number(Buffer.from(buf.subarray(i, colon)).toString('latin1'))
    if (!Number.isInteger(len) || len < 0 || colon + 1 + len > buf.length) fail()
    const s = buf.subarray(colon + 1, colon + 1 + len)
    i = colon + 1 + len
    return s
  }
  const skip = (depth: number): void => {
    if (depth > 64 || i >= buf.length) fail()
    const c = buf[i]
    if (c === 0x69) {
      const end = buf.indexOf(0x65, i)
      if (end < 0) fail()
      i = end + 1
    } else if (c === 0x6c || c === 0x64) {
      i++
      while (buf[i] !== 0x65) {
        if (i >= buf.length) fail()
        skip(depth + 1)
      }
      i++
    } else if (c >= 0x30 && c <= 0x39) {
      readString()
    } else {
      fail()
    }
  }
  if (buf[0] !== 0x64) fail()
  i = 1
  while (i < buf.length && buf[i] !== 0x65) {
    const key = Buffer.from(readString()).toString('latin1')
    const start = i
    skip(1)
    if (key === 'info') return createHash('sha1').update(buf.subarray(start, i)).digest('hex')
  }
  return fail()
}

/** Para casar nomes: minúsculas, sem acentos e só letras e números. */
export function normalizeName(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** "[Erai-raws] Black Clover 2nd Season - 01 [1080p]" → "black clover 2nd season" */
export function releaseShowName(title: string): string {
  const t = title.replace(/^\s*(\[[^\]]*\]\s*)+/, '').replace(/\[.*$/, '')
  const dash = t.search(/\s[-–]\s\d{1,4}(?:\.\d)?(?:v\d+)?(?:\s|$|~)/)
  return normalizeName(dash >= 0 ? t.slice(0, dash) : t)
}

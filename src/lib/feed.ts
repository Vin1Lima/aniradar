import { buildMagnet, normalizeInfoHash, parseMagnet } from './magnet'

export interface FeedItem {
  id: string
  title: string
  /** data em formato ISO */
  date?: string
  /** tamanho em bytes */
  size?: number
  seeders?: number
  leechers?: number
  magnet?: string
  torrentUrl?: string
}

export interface Feed {
  title: string
  items: FeedItem[]
}

const NOT_A_FEED = 'Isso não parece um feed XML.'
const UNITS: Record<string, number> = { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 }

export function parseSize(text: string): number | undefined {
  const m = text.trim().match(/^([\d.,]+)\s*([kmgt]?)i?b?(?:ytes)?$/i)
  if (!m) return undefined
  const n = Number(m[1].replace(',', '.'))
  if (!Number.isFinite(n) || n < 0) return undefined
  return Math.round(n * UNITS[m[2].toLowerCase() || 'b'])
}

export function formatBytes(n: number): string {
  const names = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = n
  let i = 0
  while (value >= 1024 && i < names.length - 1) {
    value /= 1024
    i++
  }
  const text = i === 0 || value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '')
  return `${text.replace('.', ',')} ${names[i]}`
}

function count(text: string): number | undefined {
  const n = Number(text.trim())
  return Number.isInteger(n) && n >= 0 ? n : undefined
}

function isoDate(text: string): string | undefined {
  const time = Date.parse(text.trim())
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}

function isHttp(url: string) {
  return /^https?:\/\//i.test(url)
}

function looksLikeTorrentUrl(url: string) {
  return isHttp(url) && /\.torrent(?:$|[?#])/i.test(url)
}

function parseItem(el: Element): FeedItem | null {
  let title = ''
  let guid = ''
  let date: string | undefined
  let size: number | undefined
  let seeders: number | undefined
  let leechers: number | undefined
  let magnet: string | undefined
  let torrentUrl: string | undefined
  let infoHash: string | null = null

  // um endereço encontrado num elemento: vira magnet ou link de .torrent
  const offer = (url: string, isTorrent: boolean) => {
    const u = url.trim()
    if (!u) return
    if (parseMagnet(u)) magnet ??= u
    else if (isHttp(u) && (isTorrent || looksLikeTorrentUrl(u))) torrentUrl ??= u
  }

  for (const child of Array.from(el.children)) {
    const text = child.textContent ?? ''
    switch (child.localName.toLowerCase()) {
      case 'title':
        title ||= text.trim()
        break
      case 'guid':
      case 'id':
        guid ||= text.trim()
        break
      case 'pubdate':
      case 'updated':
      case 'published':
      case 'date':
        date ??= isoDate(text)
        break
      case 'magneturi':
      case 'magnet':
        offer(text, false)
        break
      case 'infohash':
        infoHash ??= normalizeInfoHash(text)
        break
      case 'seeders':
      case 'seeds':
        seeders ??= count(text)
        break
      case 'leechers':
      case 'peers':
        leechers ??= count(text)
        break
      case 'size':
      case 'contentlength':
        size ??= parseSize(text)
        break
      case 'enclosure':
      case 'link': {
        const url = child.getAttribute('url') ?? child.getAttribute('href') ?? text
        const type = child.getAttribute('type') ?? ''
        const isTorrent = type.toLowerCase() === 'application/x-bittorrent'
        offer(url, isTorrent)
        const length = child.getAttribute('length')
        if (length && (isTorrent || child.localName === 'enclosure')) size ??= parseSize(length)
        break
      }
    }
  }

  title ||= 'Sem título'
  if (!magnet && infoHash) magnet = buildMagnet(infoHash, title)
  if (magnet) torrentUrl = undefined
  if (!magnet && !torrentUrl) return null

  const item: FeedItem = { id: guid || magnet || torrentUrl!, title }
  if (date) item.date = date
  if (size !== undefined) item.size = size
  if (seeders !== undefined) item.seeders = seeders
  if (leechers !== undefined) item.leechers = leechers
  if (magnet) item.magnet = magnet
  if (torrentUrl) item.torrentUrl = torrentUrl
  return item
}

export function parseFeed(xml: string): Feed {
  const text = xml.trim()
  if (!text.startsWith('<')) throw new Error(NOT_A_FEED)
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(text, 'text/xml')
  } catch {
    throw new Error(NOT_A_FEED)
  }
  const root = doc.documentElement
  if (!root || doc.getElementsByTagName('parsererror').length > 0) throw new Error(NOT_A_FEED)
  if (!['rss', 'feed', 'rdf'].includes(root.localName.toLowerCase())) throw new Error(NOT_A_FEED)

  const all = Array.from(doc.getElementsByTagName('*'))
  const entries = all.filter((e) => ['item', 'entry'].includes(e.localName.toLowerCase()))
  const titleEl = all.find(
    (e) => e.localName.toLowerCase() === 'title' && !entries.some((entry) => entry.contains(e)),
  )

  const items: FeedItem[] = []
  const seen = new Set<string>()
  for (const entry of entries) {
    const item = parseItem(entry)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }
  return { title: titleEl?.textContent?.trim() || 'Feed', items }
}

import { noteWrite } from './account/writes'

export interface SavedFeed {
  url: string
  title: string
}

export const FEEDS_KEY = 'aniradar:feeds:v1'
/** feed que a página Torrents abre sozinha ao entrar; escolhido pelo usuário, nunca fixo no código */
export const DEFAULT_FEED_KEY = 'aniradar:feeds:default:v1'

export function getDefaultFeed(storage: Storage): string | null {
  try {
    const url = storage.getItem(DEFAULT_FEED_KEY)
    return url && /^https?:\/\//i.test(url) ? url : null
  } catch {
    return null
  }
}

export function setDefaultFeed(storage: Storage, url: string | null): void {
  try {
    if (url) storage.setItem(DEFAULT_FEED_KEY, url)
    else storage.removeItem(DEFAULT_FEED_KEY)
    noteWrite(DEFAULT_FEED_KEY)
  } catch {
    // armazenamento bloqueado: vale só para esta visita
  }
}

function isSavedFeed(v: unknown): v is SavedFeed {
  if (!v || typeof v !== 'object') return false
  const f = v as Record<string, unknown>
  return typeof f.url === 'string' && f.url !== '' && typeof f.title === 'string'
}

export function loadFeeds(storage: Storage): SavedFeed[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(FEEDS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isSavedFeed) : []
  } catch {
    return []
  }
}

function save(storage: Storage, feeds: SavedFeed[]): SavedFeed[] {
  try {
    storage.setItem(FEEDS_KEY, JSON.stringify(feeds))
    noteWrite(FEEDS_KEY)
  } catch {
    // armazenamento cheio ou bloqueado: a lista vale só para esta visita
  }
  return feeds
}

export function addFeed(storage: Storage, feed: SavedFeed): SavedFeed[] {
  const feeds = loadFeeds(storage).filter((f) => f.url !== feed.url)
  return save(storage, [...feeds, feed])
}

export function removeFeed(storage: Storage, url: string): SavedFeed[] {
  if (getDefaultFeed(storage) === url) setDefaultFeed(storage, null)
  return save(
    storage,
    loadFeeds(storage).filter((f) => f.url !== url),
  )
}

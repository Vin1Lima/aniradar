import type { AddonStream } from './addons'
import { formatBytes } from './feed'
import type { FeedItem } from './feed'

/** Uma forma de assistir um episódio: um item do feed RSS ou um resultado de add-on do Stremio. */
export interface Version {
  key: string
  /** de onde veio: nome do add-on ou do feed */
  source: string
  title: string
  details: string[]
  seeders?: number
  /** tamanho do arquivo do episódio, em bytes */
  size?: number
  /** qualidade que o add-on informou fora do texto (2160, 1080…) */
  resolution?: number
  magnet?: string
  torrentUrl?: string
  fileIdx?: number
  /** vídeo direto por http */
  url?: string
  /** como o player se apresenta ao servidor do vídeo, e de que página diz que veio (ver AddonStream) */
  ua?: string
  referer?: string
  hls?: boolean
  /** por que parece não ser o que a pessoa pediu ("parece ser um extra"): vai para o fim da fila */
  doubt?: string
}

export function fromFeed(item: FeedItem, feedTitle: string): Version {
  const meta = [
    item.size !== undefined ? formatBytes(item.size) : null,
    item.seeders !== undefined ? `${item.seeders} seeds` : null,
  ].filter((x): x is string => !!x)
  return {
    key: `feed:${item.id}`,
    source: feedTitle,
    title: item.title,
    details: meta.length ? [meta.join(' · ')] : [],
    seeders: item.seeders,
    size: item.size,
    magnet: item.magnet,
    torrentUrl: item.torrentUrl,
  }
}

export function fromAddon(s: AddonStream, i: number): Version {
  return {
    key: `addon:${s.addon}:${s.magnet ?? s.url}:${s.fileIdx ?? ''}:${i}`,
    source: s.addon,
    title: s.title,
    details: s.details,
    seeders: s.seeders,
    size: s.size,
    resolution: s.resolution,
    magnet: s.magnet,
    fileIdx: s.fileIdx,
    url: s.url,
    ...(s.ua ? { ua: s.ua } : {}),
    ...(s.referer ? { referer: s.referer } : {}),
    ...(s.hls ? { hls: true } : {}),
  }
}

/** Mais seeds primeiro; quem não informa fica no fim, na ordem em que veio. */
export function sortVersions(list: Version[]): Version[] {
  return list
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (b.v.seeders ?? -1) - (a.v.seeders ?? -1) || a.i - b.i)
    .map(({ v }) => v)
}

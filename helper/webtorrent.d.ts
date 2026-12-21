// Declaração mínima: só o que o ajudante usa do webtorrent 3.
declare module 'webtorrent' {
  import type { EventEmitter } from 'node:events'
  import type { Readable } from 'node:stream'

  export interface WebTorrentFile {
    name: string
    path: string
    length: number
    progress: number
    select(): void
    deselect(): void
    createReadStream(opts?: { start?: number; end?: number }): Readable
  }

  export interface WebTorrentTorrent extends EventEmitter {
    infoHash: string
    name: string
    ready: boolean
    destroyed: boolean
    progress: number
    numPeers: number
    downloadSpeed: number
    uploadSpeed: number
    files: WebTorrentFile[]
    pieces: unknown[]
    deselect(start: number, end: number): void
  }

  export default class WebTorrent extends EventEmitter {
    constructor(opts?: Record<string, unknown>)
    add(id: string | Uint8Array, opts?: { path?: string; destroyStoreOnDestroy?: boolean }): WebTorrentTorrent
    remove(
      torrent: WebTorrentTorrent | string,
      opts?: { destroyStore?: boolean },
      cb?: (err?: Error | null) => void,
    ): Promise<void>
    destroy(cb?: (err?: Error) => void): void
  }
}

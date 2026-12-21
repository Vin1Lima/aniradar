import type { Readable } from 'node:stream'

export interface TorrentFile {
  index: number
  name: string
  length: number
  /** 0 a 1: quanto deste arquivo já foi baixado */
  progress: number
  isVideo: boolean
}

export interface TorrentInfo {
  infoHash: string
  name: string
  /** false enquanto os metadados não chegaram (files fica vazio) */
  ready: boolean
  progress: number
  numPeers: number
  downloadSpeed: number
  uploadSpeed: number
  files: TorrentFile[]
}

export interface ByteRange {
  start: number
  end: number
}

export interface OpenFile {
  name: string
  length: number
  createStream(range?: ByteRange): Readable
}

export interface Engine {
  /** magnet ou bytes de um .torrent; remove o torrent anterior; devolve o info hash */
  add(input: string | Uint8Array): Promise<string>
  info(infoHash: string): TorrentInfo | null
  open(infoHash: string, index: number): OpenFile | null
  remove(infoHash: string): Promise<void>
  destroy(): Promise<void>
}

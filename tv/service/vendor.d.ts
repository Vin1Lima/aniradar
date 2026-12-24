// Tipos das bibliotecas antigas (de propósito: precisam rodar no Node 4 das TVs de 2019 e 2020).
declare module 'bncode' {
  const bncode: { encode(v: unknown): Buffer; decode(b: Buffer): unknown }
  export default bncode
}

declare module 'peer-wire-swarm' {
  import type { EventEmitter } from 'node:events'
  export interface Wire extends EventEmitter {
    amChoking: boolean
    peerChoking: boolean
    peerInterested: boolean
    peerPieces: boolean[]
    peerExtensions: { extended?: boolean }
    peerAddress: string
    downloaded: number
    requests: { piece: number; offset: number }[]
    downloadSpeed(): number
    interested(): void
    unchoke(): void
    choke(): void
    have(i: number): void
    /** num objeto: com um Buffer direto, a biblioteca mandaria o ArrayBuffer inteiro por trás dele */
    bitfield(b: { buffer: Buffer }): void
    request(i: number, offset: number, length: number, cb: (err: Error | null, block: Buffer) => void): void
    cancel(i: number, offset: number, length: number): void
    extended(id: number, msg: unknown): void
    setTimeout(ms: number, cb: () => void): void
    setKeepAlive(on?: boolean): void
    destroy(): void
    on(event: 'request', cb: (i: number, offset: number, length: number, reply: (err: Error | null, block: Buffer) => void) => void): this
    on(event: 'extended', cb: (id: number, body: Buffer) => void): this
    on(event: string, cb: () => void): this
  }
  export interface Swarm extends EventEmitter {
    wires: Wire[]
    downloadSpeed(): number
    uploadSpeed(): number
    add(addr: string): void
    listen(port: number, cb: () => void): void
    destroy(): void
    on(event: 'wire', cb: (w: Wire) => void): this
  }
  export default function pws(infoHash: string, peerId: Buffer, opts: { size: number; speed?: number }): Swarm
}

declare module 'tv-discovery' {
  import type { EventEmitter } from 'node:events'
  export default function discovery(opts: { peerId: Buffer; port: number; announce: string[] }): EventEmitter & {
    setTorrent(t: unknown): void
    stop(cb?: () => void): void
  }
}

declare module 'tv-parse-torrent' {
  export interface Parsed {
    infoHash: string
    name?: string
    announce?: string[]
    infoBuffer?: Buffer
    length?: number
    pieceLength?: number
    lastPieceLength?: number
    pieces?: string[]
    files?: { path: string; name: string; length: number; offset: number }[]
  }
  export default function parse(input: string | Buffer): Parsed
}

declare module 'unzipper'

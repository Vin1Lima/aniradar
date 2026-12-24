// Motor de torrent da TV: um torrent por vez, só na memória. Os pedaços perto do que está sendo lido
// ficam; os outros saem e são baixados de novo se a pessoa voltar. O contrato é o do ajudante do PC.
// Roda do Node 4 ao 18: nada de async/await nem de funções novas do Node aqui.
import { createHash, randomBytes } from 'crypto'
import { Readable } from 'stream'
import bncode from 'bncode'
import pws from 'peer-wire-swarm'
import type { Swarm, Wire } from 'peer-wire-swarm'
import discover from 'tv-discovery'
import parseTorrent from 'tv-parse-torrent'
import type { Parsed } from 'tv-parse-torrent'
import { isVideoFile } from '../../helper/http.ts'
import { EXTRA_TRACKERS } from '../../helper/speed.ts'
import type { ByteRange, TorrentInfo } from '../../helper/types.ts'

const BLOCK = 16384
const META_MAX = 8 * 1024 * 1024
/** a porta que dizemos aos trackers; a TV não recebe conexões, só as abre */
const PORT = 6881
const MAX_CONNS = 60
const UPLOAD_SLOTS = 4
/** quanto do começo de um filme já vem antes de o player pedir */
const PREFETCH = 4 * 1024 * 1024

export interface OpenStream {
  stream: Readable
  close(): void
}

export interface TvFile {
  name: string
  length: number
  createStream(range?: ByteRange): OpenStream
  /** o trecho, se já estiver na memória; não baixa nada */
  peek(start: number, length: number): Buffer | null
  /** pede o trecho e avisa quando chegar */
  fetch(start: number, length: number, done: (data: Buffer | null) => void): void
}

export interface TvEngine {
  add(input: string | Buffer): Promise<string>
  info(infoHash: string): TorrentInfo | null
  open(infoHash: string, index: number): TvFile | null
  remove(infoHash: string): Promise<void>
  destroy(): Promise<void>
  /** bytes de vídeo na memória agora */
  memory(): number
  addPeer(address: string): void
  /** chegou mais um pedaço */
  onPiece(cb: () => void): void
}

export interface EngineOptions {
  /** bytes de vídeo guardados na memória */
  limit: number
  peers?: string[]
  /** false: não procura ninguém (testes) */
  discovery?: boolean
  /** um bloco sem resposta por este tempo é pedido também a outra pessoa */
  lateMs?: number
}

interface Partial {
  buf: Buffer
  /** quando cada bloco foi pedido; 0: ainda não; -1: já chegou */
  at: number[]
  missing: number
}

/** Quem está lendo, e até onde. */
interface Reader {
  /** posição no torrent inteiro */
  pos: number
  end: number
  /** só serve inteiro (um pedido de legenda), em vez de ir andando como o vídeo */
  whole?: boolean
  wake: () => void
}

interface Window {
  from: number
  to: number
  whole: boolean
}

const sha1 = (b: Buffer) => createHash('sha1').update(b).digest('hex')
const noop = () => {}

function createTorrent(parsed: Parsed, opts: EngineOptions, notify: () => void) {
  const lateMs = opts.lateMs || 4000
  const infoHash = parsed.infoHash
  const peerId = Buffer.concat([Buffer.from('-VS0100-'), Buffer.from(randomBytes(6).toString('hex'))])
  const swarm: Swarm = pws(infoHash, peerId, { size: MAX_CONNS, speed: 5 })
  let meta: Parsed | null = null
  let metaBytes: Buffer | null = null
  let metaParts: Buffer[] = []
  let gone = false
  let total = 0

  const store = new Map<number, Buffer>()
  const partials = new Map<number, Partial>()
  let bytes = 0
  /** já baixado alguma vez (para mostrar o progresso) */
  let seen: boolean[] = []
  let seenBytes = 0
  const readers: Reader[] = []
  /** sem ninguém lendo (entre uma conexão e outra do player), segue do último lugar */
  let idle: Reader[] = []

  const pieceOf = (at: number) => Math.floor(at / meta!.pieceLength!)
  const pieceSize = (i: number) => (i === total - 1 ? meta!.length! - i * meta!.pieceLength! : meta!.pieceLength!)

  /** Os trechos que importam agora, do mais urgente para o menos. */
  function windows(): Window[] {
    const active = readers.length ? readers.slice().reverse() : idle
    if (!meta || !active.length) return []
    const ahead = Math.max(1, Math.floor((opts.limit * 0.75) / active.length / meta.pieceLength!))
    return active.map((r) => {
      const from = pieceOf(r.pos)
      return { from, to: r.whole ? pieceOf(r.end) : Math.min(pieceOf(r.end), from + ahead - 1), whole: !!r.whole }
    })
  }

  function evict(list: Window[]) {
    const near = (i: number, back: number) => list.some((w) => i >= w.from - back && i <= w.to)
    partials.forEach((p, i) => {
      // pedido por alguém que já foi para outro lugar
      if (near(i, 0)) return
      partials.delete(i)
      bytes -= p.buf.length
    })
    // o pedaço logo antes ainda serve (legenda, voltar um pouco): só sai se não houver outro
    for (const back of [1, 0]) {
      for (const i of Array.from(store.keys())) {
        if (bytes <= opts.limit) return
        if (near(i, back)) continue
        bytes -= store.get(i)!.length
        store.delete(i)
      }
    }
  }

  function onBlock(i: number, block: number, data: Buffer) {
    const p = partials.get(i)
    if (!p || p.at[block] === -1) return
    data.copy(p.buf, block * BLOCK)
    p.at[block] = -1
    if (--p.missing > 0) return
    partials.delete(i)
    if (sha1(p.buf) !== meta!.pieces![i]) {
      bytes -= p.buf.length
      return
    }
    store.set(i, p.buf)
    if (!seen[i]) {
      seen[i] = true
      seenBytes += p.buf.length
    }
    swarm.wires.forEach((w) => w.have(i))
    readers.slice().forEach((r) => r.wake())
    notify()
  }

  /** Pede um bloco do pedaço `i` a esta pessoa; false se não há bloco a pedir. */
  function ask(wire: Wire, i: number, urgent: boolean): boolean {
    let p = partials.get(i)
    if (!p) {
      const size = pieceSize(i)
      const blocks = Math.ceil(size / BLOCK)
      const at: number[] = []
      for (let b = 0; b < blocks; b++) at.push(0)
      p = { buf: Buffer.allocUnsafe(size), at, missing: blocks }
      partials.set(i, p)
      bytes += size
    }
    let block = p.at.indexOf(0)
    if (block < 0 && urgent) {
      // tudo já foi pedido: se alguém demora no pedaço que o player espera, pede também a este
      const now = Date.now()
      const mine = (b: number) => wire.requests.some((r) => r.piece === i && r.offset === b * BLOCK)
      for (let b = 0; b < p.at.length && block < 0; b++) if (p.at[b] > 0 && now - p.at[b] > lateMs && !mine(b)) block = b
    }
    if (block < 0) return false
    const stamp = Date.now()
    p.at[block] = stamp
    const from = p
    const length = Math.min(BLOCK, p.buf.length - block * BLOCK)
    wire.request(i, block * BLOCK, length, (err, data) => {
      if (gone) return
      if (!err && data.length === length) onBlock(i, block, data)
      else if (partials.get(i) === from && from.at[block] === stamp) from.at[block] = 0
      schedule()
    })
    return true
  }

  function fill(wire: Wire, list: Window[]) {
    if (wire.peerChoking) return
    // quem é rápido recebe mais pedidos de uma vez, para não ficar parado esperando o próximo
    const depth = Math.min(48, Math.max(6, Math.ceil((wire.downloadSpeed() * 1.5) / BLOCK)))
    for (const w of list) {
      for (let i = w.from; i <= w.to; i++) {
        if (store.has(i) || !wire.peerPieces[i]) continue
        while (wire.requests.length < depth && ask(wire, i, w.whole || i < w.from + 2));
        if (wire.requests.length >= depth) return
      }
    }
  }

  let queued = false
  /** Distribui os pedidos; várias chamadas seguidas viram uma. */
  function schedule() {
    if (queued || gone) return
    queued = true
    setImmediate(() => {
      queued = false
      if (gone || !meta) return
      const list = windows()
      evict(list)
      swarm.wires
        .slice()
        .sort((a, b) => b.downloadSpeed() - a.downloadSpeed())
        .forEach((w) => fill(w, list))
    })
  }

  function setMeta(p: Parsed) {
    meta = p
    metaParts = []
    total = p.pieces!.length
    seen = []
    // um filme só: o começo já vai chegando enquanto o player abre
    const videos = p.files!.filter((f) => isVideoFile(f.name))
    if (videos.length === 1) {
      const f = videos[0]
      idle = [{ pos: f.offset, end: f.offset + Math.min(PREFETCH, f.length) - 1, wake: noop }]
    }
    schedule()
  }

  function onMetadata(wire: Wire) {
    let channel: number | null = null
    let size = 0
    wire.on('extended', (id: number, body: Buffer) => {
      try {
        if (id === 0) {
          const shake = bncode.decode(body) as { m?: { ut_metadata?: number }; metadata_size?: number }
          if (channel !== null || !shake.m || !shake.m.ut_metadata) return
          channel = shake.m.ut_metadata
          size = shake.metadata_size || 0
          if (meta || !(size > 0 && size <= META_MAX)) return
          for (let i = 0; i * BLOCK < size; i++) if (!metaParts[i]) wire.extended(channel, { msg_type: 0, piece: i })
          return
        }
        if (id !== 1) return
        const cut = body.toString('binary').indexOf('ee') + 2
        const msg = bncode.decode(body.slice(0, cut)) as { msg_type: number; piece: number }
        if (msg.msg_type === 0 && channel !== null) {
          if (!metaBytes) return wire.extended(channel, { msg_type: 2, piece: msg.piece })
          const part = metaBytes.slice(msg.piece * BLOCK, (msg.piece + 1) * BLOCK)
          return wire.extended(
            channel,
            Buffer.concat([bncode.encode({ msg_type: 1, piece: msg.piece, total_size: metaBytes.length }), part]),
          )
        }
        const count = Math.ceil(size / BLOCK)
        if (msg.msg_type !== 1 || meta || !(msg.piece >= 0 && msg.piece < count)) return
        metaParts[msg.piece] = Buffer.from(body.slice(cut))
        for (let i = 0; i < count; i++) if (!metaParts[i]) return
        const whole = Buffer.concat(metaParts)
        if (sha1(whole) !== infoHash) {
          metaParts = []
          return
        }
        metaBytes = whole
        setMeta(parseTorrent(Buffer.concat([Buffer.from('d4:info'), whole, Buffer.from('e')])))
      } catch (err) {
        // resposta estragada de uma pessoa: as outras seguem
      }
    })
    if (wire.peerExtensions.extended) {
      wire.extended(0, metaBytes ? { m: { ut_metadata: 1 }, metadata_size: metaBytes.length } : { m: { ut_metadata: 1 } })
    }
  }

  swarm.on('wire', (wire: Wire) => {
    onMetadata(wire)
    if (meta && store.size) {
      const bits = Buffer.alloc(Math.ceil(total / 8))
      store.forEach((_, i) => {
        bits[i >> 3] |= 0x80 >> (i & 7)
      })
      wire.bitfield({ buffer: bits })
    }
    wire.setKeepAlive()
    wire.setTimeout(20000, () => wire.destroy())
    wire.interested()
    wire.on('unchoke', schedule)
    wire.on('bitfield', schedule)
    wire.on('have', schedule)
    wire.on('interested', () => {
      if (swarm.wires.filter((w) => !w.amChoking).length < UPLOAD_SLOTS) wire.unchoke()
    })
    wire.on('request', (i, offset, length, reply) => {
      const piece = store.get(i)
      if (piece && length <= 128 * 1024 && offset + length <= piece.length) reply(null, piece.slice(offset, offset + length))
      else reply(new Error('não está mais na memória'), Buffer.alloc(0))
    })
    schedule()
  })

  // rede de segurança: quem demorou, quem ficou parado
  const timer = setInterval(schedule, Math.min(1000, lateMs))
  if (timer.unref) timer.unref()

  let finder: ReturnType<typeof discover> | null = null
  if (opts.discovery !== false) {
    finder = discover({ peerId, port: PORT, announce: EXTRA_TRACKERS })
    finder.on('peer', (addr: string) => swarm.add(addr))
    // tracker fora do ar é normal: os outros seguem
    finder.on('error', noop)
    finder.on('warning', noop)
    finder.setTorrent(parsed)
  }
  ;(opts.peers || []).forEach((p) => swarm.add(p))

  if (parsed.pieces && parsed.files) {
    metaBytes = parsed.infoBuffer || null
    setMeta(parsed)
  }

  /** Copia [start, end] (no torrent inteiro) do que está na memória; null se falta algum pedaço. */
  function copy(start: number, end: number): Buffer | null {
    const parts: Buffer[] = []
    for (let at = start; at <= end; ) {
      const i = pieceOf(at)
      const piece = store.get(i)
      if (!piece) return null
      const base = i * meta!.pieceLength!
      const stop = Math.min(end + 1, base + piece.length)
      parts.push(piece.slice(at - base, stop - base))
      at = stop
    }
    return parts.length === 1 ? parts[0] : Buffer.concat(parts)
  }

  const live: (() => void)[] = []

  function addReader(r: Reader): () => void {
    readers.push(r)
    let open = true
    schedule()
    const off = () => {
      if (!open) return
      open = false
      readers.splice(readers.indexOf(r), 1)
      live.splice(live.indexOf(off), 1)
      if (!readers.length) idle = [r]
      schedule()
    }
    live.push(off)
    return off
  }

  function openStream(offset: number, range: ByteRange): OpenStream {
    let wanted = false
    let done = false
    const push = () => {
      while (wanted && !done) {
        if (reader.pos > reader.end) {
          done = true
          stream.push(null)
          off()
          return
        }
        const i = pieceOf(reader.pos)
        const stop = Math.min(reader.end, (i + 1) * meta!.pieceLength! - 1, reader.pos + 256 * 1024 - 1)
        const data = copy(reader.pos, stop)
        if (!data) return
        reader.pos = stop + 1
        wanted = stream.push(data)
        // o player andou para o pedaço seguinte: a janela de download anda junto
        if (pieceOf(Math.min(reader.pos, reader.end)) !== i) schedule()
      }
    }
    const reader: Reader = { pos: offset + range.start, end: offset + range.end, wake: push }
    const stream = new Readable({
      read() {
        wanted = true
        push()
      },
    })
    const off = addReader(reader)
    return {
      stream,
      close() {
        done = true
        off()
      },
    }
  }

  return {
    infoHash,
    memory: () => bytes,
    addPeer: (a: string) => swarm.add(a),
    info(): TorrentInfo {
      const m = meta
      const partOf = (offset: number, length: number) => {
        if (!length) return 1
        let have = 0
        const last = pieceOf(offset + length - 1)
        const first = pieceOf(offset)
        for (let i = first; i <= last; i++) if (seen[i]) have++
        return have / (last - first + 1)
      }
      return {
        infoHash,
        name: (m && m.name) || parsed.name || '',
        ready: !!m,
        progress: m ? seenBytes / m.length! : 0,
        numPeers: swarm.wires.length,
        downloadSpeed: swarm.downloadSpeed(),
        uploadSpeed: swarm.uploadSpeed(),
        files: m
          ? m.files!.map((f, index) => ({
              index,
              name: fileName(m, f.path),
              length: f.length,
              progress: partOf(f.offset, f.length),
              isVideo: isVideoFile(f.name),
            }))
          : [],
      }
    },
    open(index: number): TvFile | null {
      const f = meta && meta.files![index]
      if (!f) return null
      return {
        name: f.name,
        length: f.length,
        createStream: (range) => openStream(f.offset, range || { start: 0, end: f.length - 1 }),
        peek: (start, length) =>
          gone || start < 0 || start >= f.length ? null : copy(f.offset + start, f.offset + Math.min(f.length, start + length) - 1),
        fetch(start, length, done) {
          if (gone || start < 0 || start >= f.length) return done(null)
          const from = f.offset + start
          const to = f.offset + Math.min(f.length, start + length) - 1
          const now = copy(from, to)
          if (now) return done(now)
          let answered = false
          const reader: Reader = {
            pos: from,
            end: to,
            whole: true,
            wake() {
              const data = copy(from, to)
              if (!data || answered) return
              answered = true
              off()
              done(data)
            },
          }
          const off = addReader(reader)
        },
      }
    },
    destroy() {
      if (gone) return
      gone = true
      clearInterval(timer)
      live.slice().forEach((off) => off())
      if (finder) finder.stop(noop)
      swarm.destroy()
      store.clear()
      partials.clear()
      bytes = 0
    },
  }
}

/** Num pacote, a pasta raiz não entra no nome; barra sempre normal. */
function fileName(meta: Parsed, path: string): string {
  const clean = path.replace(/\\/g, '/')
  const root = `${meta.name}/`
  return meta.files!.length > 1 && clean.indexOf(root) === 0 ? clean.slice(root.length) : clean
}

export function createTvEngine(opts: EngineOptions): TvEngine {
  let current: ReturnType<typeof createTorrent> | null = null
  let heard: () => void = noop
  const find = (hash: string) => (current && current.infoHash === hash ? current : null)
  const drop = () => {
    if (current) current.destroy()
    current = null
  }
  return {
    add: (input) =>
      new Promise((resolve) => {
        const parsed = parseTorrent(input)
        if (!parsed || !parsed.infoHash) throw new Error('não é um torrent')
        drop()
        current = createTorrent(parsed, opts, () => heard())
        resolve(parsed.infoHash)
      }),
    info(hash) {
      const t = find(hash)
      return t ? t.info() : null
    },
    open(hash, index) {
      const t = find(hash)
      return t ? t.open(index) : null
    },
    remove(hash) {
      if (find(hash)) drop()
      return Promise.resolve()
    },
    destroy() {
      drop()
      return Promise.resolve()
    },
    memory: () => (current ? current.memory() : 0),
    addPeer(address) {
      if (current) current.addPeer(address)
    },
    onPiece(cb) {
      heard = cb
    },
  }
}

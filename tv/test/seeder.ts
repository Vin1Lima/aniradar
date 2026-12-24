// Um torrent de mentira e quem o compartilha, tudo dentro do teste (sem internet).
import { createHash } from 'node:crypto'
import bncode from 'bncode'
import pws from 'peer-wire-swarm'

const sha1 = (b: Buffer) => createHash('sha1').update(b).digest()

export interface Fake {
  torrent: Buffer
  info: Buffer
  infoHash: string
  data: Buffer
  pieceLength: number
}

/** Bytes diferentes em cada lugar, sempre os mesmos. */
export function noise(length: number, seed = 1): Buffer {
  const b = Buffer.alloc(length)
  let x = seed
  for (let i = 0; i < length; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    b[i] = x >> 16
  }
  return b
}

export function makeTorrent(files: { path: string[]; data: Buffer }[], pieceLength: number): Fake {
  const data = Buffer.concat(files.map((f) => f.data))
  const hashes: Buffer[] = []
  for (let i = 0; i < data.length; i += pieceLength) hashes.push(sha1(data.subarray(i, i + pieceLength)))
  const base = { 'piece length': pieceLength, pieces: Buffer.concat(hashes) }
  const info = bncode.encode(
    files.length === 1 && files[0].path.length === 1
      ? { ...base, name: files[0].path[0], length: data.length }
      : { ...base, name: 'Pacote', files: files.map((f) => ({ length: f.data.length, path: f.path })) },
  )
  return {
    torrent: Buffer.concat([Buffer.from('d4:info'), info, Buffer.from('e')]),
    info,
    infoHash: sha1(info).toString('hex'),
    data,
    pieceLength,
  }
}

export interface Seeder {
  address: string
  /** pedaços pedidos, na ordem em que chegaram */
  asked: number[]
  close(): void
}

let nextPort = 21000 + (process.pid % 20000)

/** `bad`: estes pedaços vão estragados na primeira vez. `delay`: demora de cada resposta, em ms. */
export function seed(fake: Fake, opts: { bad?: number[]; delay?: number; silent?: number[] } = {}): Promise<Seeder> {
  const port = nextPort++
  const swarm = pws(fake.infoHash, Buffer.from('-SEEDER-000000000000'), { size: 20 })
  const total = Math.ceil(fake.data.length / fake.pieceLength)
  const bits = Buffer.alloc(Math.ceil(total / 8))
  for (let i = 0; i < total; i++) bits[i >> 3] |= 0x80 >> (i & 7)
  const bad = new Set(opts.bad)
  const asked: number[] = []
  swarm.on('wire', (wire) => {
    wire.on('extended', (id, body) => {
      if (id === 0) {
        const theirs = bncode.decode(body) as { m?: { ut_metadata?: number } }
        const channel = theirs.m?.ut_metadata
        wire.on('extended', (id2, ext) => {
          if (id2 !== 1 || channel === undefined) return
          const { piece } = bncode.decode(ext) as { piece: number }
          const head = bncode.encode({ msg_type: 1, piece, total_size: fake.info.length })
          wire.extended(channel, Buffer.concat([head, fake.info.subarray(piece * 16384, (piece + 1) * 16384)]))
        })
      }
    })
    wire.extended(0, { m: { ut_metadata: 1 }, metadata_size: fake.info.length })
    wire.bitfield({ buffer: bits })
    wire.on('interested', () => wire.unchoke())
    wire.on('request', (index, offset, length, reply) => {
      if (asked[asked.length - 1] !== index) asked.push(index)
      if (opts.silent?.includes(index)) return
      const start = index * fake.pieceLength + offset
      let block = fake.data.subarray(start, start + length)
      if (bad.has(index) && offset === 0) {
        bad.delete(index)
        block = Buffer.alloc(block.length)
      }
      if (opts.delay) setTimeout(() => reply(null, block), opts.delay)
      else reply(null, block)
    })
  })
  return new Promise((resolve) => {
    swarm.listen(port, () => resolve({ address: `127.0.0.1:${port}`, asked, close: () => swarm.destroy() }))
  })
}

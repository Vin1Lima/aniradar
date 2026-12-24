// Monta um MKV mínimo: o bastante para testar a leitura de faixas, índice e legendas.
import { deflateSync } from 'node:zlib'

const id = (hex: string) => Buffer.from(hex, 'hex')
const size = (n: number) => {
  const b = Buffer.alloc(8)
  b.writeUInt32BE(Math.floor(n / 2 ** 32), 0)
  b.writeUInt32BE(n >>> 0, 4)
  b[0] = 0x01
  return b
}
const el = (hex: string, ...body: Buffer[]) => {
  const all = Buffer.concat(body)
  return Buffer.concat([id(hex), size(all.length), all])
}
const uint = (hex: string, n: number) => {
  const b = Buffer.alloc(6)
  b.writeUIntBE(n, 0, 6)
  return el(hex, b)
}
const str = (hex: string, s: string) => el(hex, Buffer.from(s))

export interface TrackSpec {
  number: number
  type: 'video' | 'audio' | 'sub'
  codec: string
  lang?: string
  name?: string
  forced?: boolean
  zlib?: boolean
}
export interface LineSpec {
  track: number
  at: number
  secs: number
  text: string
}
export interface MkvSpec {
  tracks: TrackSpec[]
  lines: LineSpec[]
  chapters?: { at: number; title: string }[]
  /** duração em segundos: um bloco (cluster) a cada 2 s */
  secs: number
  /** bytes de vídeo por bloco */
  weight?: number
  noCues?: boolean
}

const TYPE = { video: 1, audio: 2, sub: 17 }

export function makeMkv(spec: MkvSpec): Buffer {
  const head = el('1a45dfa3', str('4282', 'matroska'))
  const info = el('1549a966', uint('2ad7b1', 1_000_000))
  const tracks = el(
    '1654ae6b',
    ...spec.tracks.map((t) =>
      el(
        'ae',
        uint('d7', t.number),
        uint('83', TYPE[t.type]),
        str('86', t.codec),
        ...(t.lang ? [str('22b59c', t.lang)] : []),
        ...(t.name ? [str('536e', t.name)] : []),
        ...(t.forced ? [uint('55aa', 1)] : []),
        ...(t.zlib ? [el('6d80', el('6240', el('5034', uint('4254', 0))))] : []),
      ),
    ),
  )
  const chapters = spec.chapters
    ? el(
        '1043a770',
        el(
          '45b9',
          ...spec.chapters.map((c) => el('b6', uint('91', c.at * 1e9), el('80', str('85', c.title)))),
        ),
      )
    : Buffer.alloc(0)

  const zlib = new Set(spec.tracks.filter((t) => t.zlib).map((t) => t.number))
  const block = (track: number, rel: number, data: Buffer) => {
    const h = Buffer.alloc(4)
    h[0] = 0x80 | track
    h.writeInt16BE(rel, 1)
    return Buffer.concat([h, data])
  }
  const clusters: { at: number; data: Buffer }[] = []
  for (let at = 0; at < spec.secs; at += 2) {
    const mine = spec.lines.filter((l) => l.at >= at && l.at < at + 2)
    clusters.push({
      at,
      data: el(
        '1f43b675',
        uint('e7', at * 1000),
        el('a3', block(1, 0, Buffer.alloc(spec.weight ?? 500, 7))),
        ...mine.map((l) => {
          const raw = Buffer.from(l.text)
          const data = zlib.has(l.track) ? deflateSync(raw) : raw
          return el('a0', el('a1', block(l.track, Math.round((l.at - at) * 1000), data)), uint('9b', l.secs * 1000))
        }),
      ),
    })
  }

  // o índice fica no fim; quem diz onde é o SeekHead, no começo (de tamanho fixo aqui)
  const seek = (cuesAt: number) => el('114d9b74', el('4dbb', el('53ab', id('1c53bb6b')), uint('53ac', cuesAt)))
  const before = seek(0).length + info.length + tracks.length + chapters.length
  let pos = before
  const points = clusters.map((c) => {
    const p = { at: c.at, pos }
    pos += c.data.length
    return p
  })
  const cues = el(
    '1c53bb6b',
    ...points.map((p) => el('bb', uint('b3', p.at * 1000), el('b7', uint('f7', 1), uint('f1', p.pos)))),
  )
  const body = [spec.noCues ? el('ec', Buffer.alloc(seek(0).length - 9)) : seek(pos), info, tracks, chapters]
  return Buffer.concat([head, el('18538067', ...body, ...clusters.map((c) => c.data), ...(spec.noCues ? [] : [cues]))])
}

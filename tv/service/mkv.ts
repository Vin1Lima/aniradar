// Lê de um MKV o que o player da TV não entrega direito: nomes das faixas, capítulos e legendas em
// texto. Lê só o que o vídeo já baixou para tocar (fora o cabeçalho e o índice), sem gastar internet.
import { inflateSync } from 'zlib'

export interface MkvSource {
  size: number
  /** o trecho, se já estiver aqui */
  peek(start: number, length: number): Buffer | null
  /** busca o trecho, mesmo que precise baixar */
  fetch(start: number, length: number, done: (data: Buffer | null) => void): void
}

export interface MkvTrack {
  number: number
  codec: string
  lang?: string
  title?: string
}
export interface MkvSub extends MkvTrack {
  codec: 'srt' | 'ass' | 'vtt'
  forced: boolean
}
export interface MkvInfo {
  /** o cabeçalho já foi lido (ou não há o que ler) */
  ready: boolean
  subs: MkvSub[]
  audio: MkvTrack[]
  chapters: { time: number; title?: string }[]
}
export interface Cue {
  start: number
  end: number
  text: string
}
export interface Mkv {
  info(): MkvInfo
  /** as falas perto deste segundo; until: até onde o arquivo já foi lido */
  cues(track: number, at: number): { cues: Cue[]; until: number }
  /** chegou mais um pedaço do arquivo */
  advance(): void
}

const ID = {
  ebml: 0x1a45dfa3,
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  info: 0x1549a966,
  tracks: 0x1654ae6b,
  chapters: 0x1043a770,
  cues: 0x1c53bb6b,
  cluster: 0x1f43b675,
  timecode: 0xe7,
  simpleBlock: 0xa3,
  blockGroup: 0xa0,
}
/** cabeçalho, índice ou capítulos maiores que isto não são de um arquivo normal */
const BODY_MAX = 16 * 1024 * 1024
const SUB_MAX = 1024 * 1024
const KEEP_AHEAD = 90
const KEEP_BEHIND = 300
const MAX_LINES = 6000
/** legenda sem duração fica na tela por este tempo */
const DEFAULT_SECS = 4

const SUB_CODEC: Record<string, MkvSub['codec']> = {
  'S_TEXT/UTF8': 'srt',
  'S_TEXT/ASS': 'ass',
  'S_TEXT/SSA': 'ass',
  S_ASS: 'ass',
  S_SSA: 'ass',
  'S_TEXT/WEBVTT': 'vtt',
}

interface Head {
  id: number
  /** -1: tamanho não informado */
  size: number
  /** onde começa o conteúdo, a partir do início do elemento */
  skip: number
}

function readHead(b: Buffer, at = 0): Head | null {
  if (at >= b.length) return null
  const idLen = width(b[at])
  if (!idLen || idLen > 4 || at + idLen >= b.length) return null
  const lenLen = width(b[at + idLen])
  if (!lenLen || at + idLen + lenLen > b.length) return null
  const id = b.readUIntBE(at, idLen)
  let size = b[at + idLen] & (0xff >> lenLen)
  let ones = size === 0xff >> lenLen
  for (let i = 1; i < lenLen; i++) {
    const v = b[at + idLen + i]
    size = size * 256 + v
    ones = ones && v === 0xff
  }
  return { id, size: ones ? -1 : size, skip: idLen + lenLen }
}

function width(first: number): number {
  for (let n = 1; n <= 8; n++) if (first & (0x100 >> n)) return n
  return 0
}

/** Os filhos diretos de um elemento já lido por inteiro. */
function children(b: Buffer): { id: number; body: Buffer }[] {
  const out: { id: number; body: Buffer }[] = []
  for (let at = 0; at < b.length; ) {
    const h = readHead(b, at)
    if (!h || h.size < 0) break
    const start = at + h.skip
    out.push({ id: h.id, body: b.slice(start, start + h.size) })
    at = start + h.size
  }
  return out
}

const num = (b: Buffer) => {
  let n = 0
  for (let i = 0; i < b.length && i < 8; i++) n = n * 256 + b[i]
  return n
}
const text = (b: Buffer) => b.toString('utf8').replace(/\0+$/, '').trim()
const only = (list: { id: number; body: Buffer }[], id: number) => list.filter((c) => c.id === id).map((c) => c.body)
const first = (list: { id: number; body: Buffer }[], id: number): Buffer | undefined => only(list, id)[0]

type Unpack = (b: Buffer) => Buffer

/** Como desfazer a compressão da faixa; null se ela não dá para ler (cifrada ou método antigo). */
function unpacker(track: { id: number; body: Buffer }[]): Unpack | null {
  const all = first(track, 0x6d80)
  if (!all) return (b) => b
  let unpack: Unpack | null = (b) => b
  for (const enc of only(children(all), 0x6240)) {
    const parts = children(enc)
    const comp = first(parts, 0x5034)
    if (!comp) return null
    const opts = children(comp)
    const algo = first(opts, 0x4254)
    const settings = first(opts, 0x4255) || Buffer.alloc(0)
    const kind = algo ? num(algo) : 0
    if (kind === 0) unpack = (b) => inflateSync(b)
    else if (kind === 3) unpack = (b) => Buffer.concat([settings, b])
    else return null
  }
  return unpack
}

export function openMkv(src: MkvSource): Mkv {
  const out: MkvInfo = { ready: false, subs: [], audio: [], chapters: [] }
  const unpack: Record<number, Unpack> = {}
  const lines: Record<number, Record<string, Cue>> = {}
  let lineCount = 0
  /** nanossegundos por unidade de tempo */
  let scale = 1e6
  let base = 0
  let firstCluster = -1
  let index: { time: number; pos: number }[] = []
  let indexKnown = false
  /** onde a leitura das falas está */
  let scan: { pos: number; from: number; time: number; cluster: number; stuck: boolean } | null = null
  let goal = 0

  const secs = (units: number) => (units * scale) / 1e9

  function parseTracks(body: Buffer) {
    for (const entry of only(children(body), 0xae)) {
      const t = children(entry)
      const get = (id: number) => first(t, id)
      const number = num(get(0xd7) || Buffer.alloc(0))
      const type = num(get(0x83) || Buffer.alloc(0))
      const codecId = text(get(0x86) || Buffer.alloc(0))
      const lang = text(get(0x22b59d) || get(0x22b59c) || Buffer.from('eng'))
      const title = text(get(0x536e) || Buffer.alloc(0))
      const common = { number, ...(lang && lang !== 'und' ? { lang } : {}), ...(title ? { title } : {}) }
      if (type === 2) {
        out.audio.push({ ...common, codec: codecId.replace(/^A_/, '').split('/')[0].toLowerCase() })
      } else if (type === 17 && SUB_CODEC[codecId]) {
        const how = unpacker(t)
        if (!how) continue
        unpack[number] = how
        lines[number] = {}
        out.subs.push({ ...common, codec: SUB_CODEC[codecId], forced: num(get(0x55aa) || Buffer.alloc(0)) === 1 })
      }
    }
  }

  function parseChapters(body: Buffer) {
    const edition = first(children(body), 0x45b9)
    if (!edition) return
    for (const atom of only(children(edition), 0xb6)) {
      const c = children(atom)
      const start = first(c, 0x91)
      if (!start) continue
      const display = first(c, 0x80)
      const name = display && first(children(display), 0x85)
      out.chapters.push({ time: num(start) / 1e9, ...(name ? { title: text(name) } : {}) })
    }
    out.chapters.sort((a, b) => a.time - b.time)
  }

  function parseIndex(body: Buffer) {
    for (const point of only(children(body), 0xbb)) {
      const p = children(point)
      const time = first(p, 0xb3)
      const where = first(p, 0xb7)
      const pos = where && first(children(where), 0xf1)
      if (time && pos) index.push({ time: secs(num(time)), pos: base + num(pos) })
    }
    index.sort((a, b) => a.time - b.time)
  }

  function finish() {
    out.ready = true
  }

  let cuesAt = -1
  function loadIndex() {
    const done = () => {
      indexKnown = true
      advance()
    }
    if (cuesAt < 0 || !out.subs.length) return done()
    src.fetch(cuesAt, 16, (b) => {
      const h = b && readHead(b)
      if (!h || h.id !== ID.cues || h.size <= 0 || h.size > BODY_MAX) return done()
      src.fetch(cuesAt + h.skip, h.size, (body) => {
        if (body) parseIndex(body)
        done()
      })
    })
  }

  /** Anda pelos elementos do começo do arquivo até o primeiro bloco de vídeo. */
  function walk(pos: number, steps: number) {
    if (steps > 200 || pos >= src.size) {
      finish()
      return loadIndex()
    }
    src.fetch(pos, 16, (b) => {
      const h = b && readHead(b)
      if (!h) {
        finish()
        return loadIndex()
      }
      if (h.id === ID.cluster) {
        firstCluster = pos
        finish()
        return loadIndex()
      }
      const next = () => (h.size < 0 ? walk(src.size, steps) : walk(pos + h.skip + h.size, steps + 1))
      const wanted = [ID.seekHead, ID.info, ID.tracks, ID.chapters].indexOf(h.id) >= 0
      if (!wanted || h.size <= 0 || h.size > BODY_MAX) return next()
      src.fetch(pos + h.skip, h.size, (body) => {
        if (!body) return next()
        if (h.id === ID.info) {
          const s = first(children(body), 0x2ad7b1)
          if (s) scale = num(s) || 1e6
        } else if (h.id === ID.tracks) parseTracks(body)
        else if (h.id === ID.chapters) parseChapters(body)
        else {
          for (const seek of only(children(body), 0x4dbb)) {
            const s = children(seek)
            const id = first(s, 0x53ab)
            const at = first(s, 0x53ac)
            if (id && at && num(id) === ID.cues) cuesAt = base + num(at)
          }
        }
        next()
      })
    })
  }

  function addLine(track: number, at: number, data: Buffer, units: number | null) {
    let raw: string
    try {
      raw = unpack[track](data).toString('utf8').replace(/\0+$/, '')
    } catch (err) {
      return
    }
    const sub = out.subs.filter((s) => s.number === track)[0]
    // no MKV, a linha ASS vem como "ordem,camada,estilo,nome,margens (3),efeito,texto"
    if (sub.codec === 'ass') raw = raw.split(',').slice(8).join(',')
    if (!raw.trim()) return
    const start = secs(scan!.cluster + at)
    const end = start + (units === null ? DEFAULT_SECS : secs(units))
    const key = `${scan!.pos}`
    if (lines[track][key]) return
    lines[track][key] = { start, end, text: raw }
    lineCount++
  }

  /** Se for de uma legenda nossa, devolve a faixa, o tempo e onde começa o texto. */
  function blockHead(b: Buffer): { track: number; at: number; skip: number } | null {
    const w = width(b[0])
    if (!w || b.length < w + 3) return null
    let track = b[0] & (0xff >> w)
    for (let i = 1; i < w; i++) track = track * 256 + b[i]
    return unpack[track] ? { track, at: b.readInt16BE(w), skip: w + 3 } : null
  }

  function prune() {
    if (lineCount <= MAX_LINES || !scan) return
    const oldest = Math.min(goal, scan.time) - KEEP_BEHIND
    for (const track of Object.keys(lines)) {
      const mine = lines[Number(track)]
      for (const key of Object.keys(mine)) {
        if (mine[key].end >= oldest) continue
        delete mine[key]
        lineCount--
      }
    }
    scan.from = Math.max(scan.from, oldest)
  }

  function advance() {
    if (!scan || scan.stuck) return
    for (;;) {
      if (scan.pos >= src.size) {
        scan.time = Infinity
        return
      }
      const b = src.peek(scan.pos, 32)
      if (!b) return
      const h = readHead(b)
      if (!h || (h.size < 0 && h.id !== ID.cluster)) {
        // arquivo estragado neste ponto: espera um pulo
        scan.stuck = true
        return
      }
      const body = scan.pos + h.skip
      if (h.id === ID.cluster) {
        scan.pos = body
        continue
      }
      if (h.id === ID.timecode) {
        if (h.size > 8) {
          scan.stuck = true
          return
        }
        scan.cluster = num(b.slice(h.skip, h.skip + h.size))
        scan.time = Math.max(scan.time, secs(scan.cluster))
      } else if (h.id === ID.simpleBlock && h.size < SUB_MAX) {
        const bh = blockHead(b.slice(h.skip))
        if (bh) {
          const data = src.peek(body, h.size)
          if (!data) return
          addLine(bh.track, bh.at, data.slice(bh.skip), null)
        }
      } else if (h.id === ID.blockGroup && h.size < SUB_MAX) {
        const inner = readHead(b, h.skip)
        if (inner && inner.id === 0xa1 && blockHead(b.slice(h.skip + inner.skip))) {
          const data = src.peek(body, h.size)
          if (!data) return
          const parts = children(data)
          const block = first(parts, 0xa1)
          const length = first(parts, 0x9b)
          const bh = block && blockHead(block)
          if (block && bh) addLine(bh.track, bh.at, block.slice(bh.skip), length ? num(length) : null)
        }
      }
      scan.pos = body + h.size
      prune()
    }
  }

  /** Começa a ler as falas do bloco que toca neste segundo. */
  function startAt(at: number) {
    let pos = firstCluster
    let time = 0
    for (const p of index) {
      if (p.time > at) break
      pos = p.pos
      time = p.time
    }
    if (pos < 0) return
    if (scan) {
      // já está lendo daqui em diante, ou não há índice para saber onde fica o ponto novo
      if (!index.length || (at >= scan.from && pos <= scan.pos)) return
    }
    scan = { pos, from: time, time, cluster: 0, stuck: false }
  }

  if (src.size > 0) {
    src.fetch(0, 16, (b) => {
      const h = b && readHead(b)
      if (!h || h.id !== ID.ebml || h.size < 0) return finish()
      const at = h.skip + h.size
      src.fetch(at, 16, (s) => {
        const seg = s && readHead(s)
        if (!seg || seg.id !== ID.segment) return finish()
        base = at + seg.skip
        walk(base, 0)
      })
    })
  } else finish()

  return {
    info: () => out,
    advance,
    cues(track, at) {
      goal = at
      if (!lines[track]) return { cues: [], until: Infinity }
      if (indexKnown) {
        // pulou para fora do que foi lido (ou a leitura ficou para trás do vídeo): recomeça ali
        if (!scan || at < scan.from || at > scan.time) startAt(at)
        advance()
      }
      const mine = lines[track]
      const cues = Object.keys(mine)
        .map((k) => mine[k])
        .filter((c) => c.end > at - 1 && c.start < at + KEEP_AHEAD)
        .sort((a, b) => a.start - b.start || a.end - b.end)
      return { cues, until: scan ? scan.time : 0 }
    },
  }
}

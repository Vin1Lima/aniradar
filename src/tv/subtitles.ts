// Legendas desenhadas pelo próprio app: a TV só mostra as de dentro do arquivo, e sem acentos em alguns modelos.

export interface TvCue {
  /** segundos */
  start: number
  end: number
  text: string
  /** placa ou fala do alto da tela */
  top: boolean
}

export interface Lines {
  top: string[]
  bottom: string[]
}

export const NO_LINES: Lines = { top: [], bottom: [] }
/** músicas com efeito empilham dezenas de camadas; mais que isto cobre o vídeo */
const MAX_LINES = 4

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', lrm: '', rlm: '' }

/** Texto puro de uma fala de SRT, VTT ou ASS; null quando não sobra texto (desenhos do ASS). */
export function cleanLine(raw: string): { text: string; top: boolean } | null {
  let top = false
  let drawing = false
  let out = ''
  for (const piece of raw.split(/(\{[^}]*\})/)) {
    if (piece[0] === '{' && piece[piece.length - 1] === '}') {
      const p = piece.match(/\\p(\d+)/g)
      if (p) drawing = !/\\p0+$/.test(p[p.length - 1])
      if (/\\an[789]|\\a[567](?!\d)/.test(piece) || (/\\(?:pos|move)\(/.test(piece) && !/\\an?\d/.test(piece))) top = true
      // no SRT, chave sem código é texto mesmo
      if (piece.indexOf('\\') < 0 && !/^\{\s*\}$/.test(piece) && !drawing) out += piece
    } else if (!drawing) out += piece
  }
  const text = out
    .replace(/<\/?[a-z][^>]*>|<\d[\d:.]*>/gi, '')
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, ' ')
    .replace(/\\h/g, '\u00a0')
    .replace(/&([a-z]+);/gi, (all, name: string) => ENTITY[name.toLowerCase()] ?? all)
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
  return text ? { text, top } : null
}

function seconds(text: string): number {
  const parts = text.trim().replace(',', '.').split(':').map(Number)
  return parts.reduce((total, n) => total * 60 + n, 0)
}

function parseAss(lines: string[]): TvCue[] {
  let fields = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']
  let events = false
  const cues: TvCue[] = []
  for (const line of lines) {
    if (line[0] === '[') events = /^\[events\]/i.test(line)
    else if (events && /^format:/i.test(line)) fields = line.slice(7).split(',').map((f) => f.trim().toLowerCase())
    else if (events && /^dialogue:/i.test(line)) {
      const parts = line.slice(9).split(',')
      const values = [...parts.slice(0, fields.length - 1), parts.slice(fields.length - 1).join(',')]
      const get = (name: string) => values[fields.indexOf(name)] ?? ''
      const clean = cleanLine(get('text'))
      const [start, end] = [seconds(get('start')), seconds(get('end'))]
      if (clean && end > start) cues.push({ start, end, ...clean })
    }
  }
  return cues
}

/** Lê um arquivo de legenda inteiro (SRT, VTT ou ASS/SSA). */
export function parseSubs(file: string): TvCue[] {
  const lines = file.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')
  const cues = lines.some((l) => /^\[(script info|events)\]/i.test(l)) ? parseAss(lines) : parseTimed(lines)
  return cues.sort((a, b) => a.start - b.start)
}

function parseTimed(lines: string[]): TvCue[] {
  const cues: TvCue[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)(.*)$/)
    if (!m) continue
    const text: string[] = []
    while (i + 1 < lines.length && lines[i + 1].trim()) text.push(lines[++i])
    const clean = cleanLine(text.join('\n'))
    const [start, end] = [seconds(m[1]), seconds(m[2])]
    const line = m[3].match(/\bline:(-?\d+)(%?)/)
    const high = !!line && Number(line[1]) >= 0 && Number(line[1]) < (line[2] ? 40 : 6)
    if (clean && end > start) cues.push({ start, end, text: clean.text, top: clean.top || high })
  }
  return cues
}

/** As falas deste segundo, sem repetir as camadas iguais do ASS. */
export function activeLines(cues: TvCue[], time: number): Lines {
  const out: Lines = { top: [], bottom: [] }
  for (const c of cues) {
    if (time < c.start || time >= c.end) continue
    const place = c.top ? out.top : out.bottom
    if (place.length < MAX_LINES && place.indexOf(c.text) < 0) place.push(c.text)
  }
  return out
}

/** UTF-8 ou, se não for, o Windows-1252 das legendas antigas em português. */
export function decodeText(bytes: ArrayBuffer): string {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (head[0] === 0xfe && head[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

// Os pedaços já convertidos, no tempo do filme.

export interface Segment {
  n: number
  /** segundos do filme */
  from: number
  to: number
}

/** Lê a lista que o mpv vai escrevendo. [start]: segundo do filme onde a conversão começou. */
export function parsePlaylist(text: string, start: number): { segments: Segment[]; done: boolean } {
  const segments: Segment[] = []
  let at = start
  let length: number | null = null
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('#EXTINF:')) length = parseFloat(line.slice(8))
    const n = /^lista(\d+)\.m4s$/.exec(line)?.[1]
    if (n === undefined || length === null || !(length > 0)) continue
    segments.push({ n: Number(n), from: at, to: at + length })
    at += length
    length = null
  }
  return { segments, done: text.includes('#EXT-X-ENDLIST') }
}

const BEHIND_SECS = 10
const AHEAD_SECS = 40

/** O que quem assiste precisa saber agora: um filme inteiro teria milhares de pedaços. */
export const segmentsAround = (segments: Segment[], pos: number): Segment[] =>
  segments.filter((s) => s.to > pos - BEHIND_SECS && s.from < pos + AHEAD_SECS)

/** Esperar a conversão chegar lá é mais rápido que começar outra. */
const SOON_SECS = 15

export interface Progress {
  start: number
  segments: Segment[]
  done: boolean
}

/** O ponto [t] está neste trecho, ou vai estar logo? */
export function covers({ start, segments, done }: Progress, t: number): boolean {
  const first = segments[0]?.from ?? start
  const last = segments.at(-1)?.to ?? start
  // no fim do filme, a última imagem pode ficar um pouco depois do último pedaço
  return t >= first - 0.5 && t <= last + (done ? 1 : SOON_SECS)
}

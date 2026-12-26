// Estado do player (vindo do mpv) e comandos que a tela manda. Usado pelo processo do
// Electron, que conversa com o mpv, e pela tela do player, que só desenha e pede coisas.
import type { Fit } from './fit.ts'
import type { SubStyle } from './subStyle.ts'

export interface MpvTrack {
  id: number
  type: 'audio' | 'sub' | 'video'
  title?: string
  lang?: string
  codec?: string
  selected: boolean
  external: boolean
  /** legenda forçada (só placas e falas em outra língua) */
  forced?: boolean
}

export interface TimeRange {
  start: number
  end: number
}

export interface PlayerState {
  paused: boolean
  /** segundos */
  time: number
  duration: number | null
  /** o mpv parou para encher o buffer */
  buffering: boolean
  /** 0 a 100 enquanto enche o buffer */
  bufferPercent: number | null
  /** trechos já baixados e prontos para tocar */
  buffered: TimeRange[]
  volume: number
  muted: boolean
  speed: number
  /** segundos; positivo atrasa a legenda */
  subDelay: number
  tracks: MpvTrack[]
  /** o vídeo já começou a tocar (o mpv avisa com "playback-restart") */
  started: boolean
  ended: boolean
  seeking: boolean
  /** capítulos do arquivo (o mpv só diz onde cada um começa) */
  chapters: { title?: string; time: number }[]
  /** o vídeo não tem o formato da tela: sobram faixas, e dá para ampliar */
  bars?: boolean
}

export const INITIAL_STATE: PlayerState = {
  paused: false,
  time: 0,
  duration: null,
  buffering: false,
  bufferPercent: null,
  buffered: [],
  volume: 100,
  muted: false,
  speed: 1,
  subDelay: 0,
  tracks: [],
  started: false,
  ended: false,
  seeking: false,
  chapters: [],
}

/** Propriedades do mpv que o player acompanha. */
export const OBSERVED = [
  'pause',
  'time-pos',
  'duration',
  'paused-for-cache',
  'cache-buffering-state',
  'demuxer-cache-state',
  'volume',
  'mute',
  'speed',
  'sub-delay',
  'track-list',
  'eof-reached',
  'seeking',
  'chapter-list',
] as const

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function parseTracks(data: unknown): MpvTrack[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((t): MpvTrack[] => {
    if (!t || typeof t !== 'object') return []
    const r = t as Record<string, unknown>
    if (typeof r.id !== 'number' || (r.type !== 'audio' && r.type !== 'sub' && r.type !== 'video')) return []
    return [
      {
        id: r.id,
        type: r.type,
        title: str(r.title),
        lang: str(r.lang),
        codec: str(r.codec),
        selected: r.selected === true,
        external: r.external === true,
        ...(r.forced === true ? { forced: true } : {}),
      },
    ]
  })
}

function parseChapters(data: unknown): PlayerState['chapters'] {
  if (!Array.isArray(data)) return []
  return data.flatMap((c) => {
    const time = num((c as { time?: unknown } | null)?.time)
    const title = str((c as { title?: unknown } | null)?.title)
    return time == null ? [] : [{ ...(title ? { title } : {}), time }]
  })
}

function parseRanges(data: unknown): TimeRange[] {
  const ranges = (data as { 'seekable-ranges'?: unknown } | null)?.['seekable-ranges']
  if (!Array.isArray(ranges)) return []
  return ranges.flatMap((r): TimeRange[] => {
    const start = num((r as { start?: unknown })?.start)
    const end = num((r as { end?: unknown })?.end)
    return start != null && end != null && end > start ? [{ start, end }] : []
  })
}

/**
 * O mpv começou a tocar de verdade. Não dá para usar a janela pronta (vo-configured): com a
 * janela forçada ela fica pronta antes de o arquivo abrir.
 */
export const markStarted = (s: PlayerState): PlayerState => (s.started ? s : { ...s, started: true })

/**
 * Quanto antes da duração o mpv pode parar e ainda ser o fim de verdade. No fim ele fica no último
 * quadro, e a duração do arquivo é a da faixa mais longa (um áudio ou uma legenda que passam do vídeo)
 * ou vem arredondada: a diferença é de frações de segundo a poucos segundos. A margem é folgada
 * porque errar para um lado custa pouco (perder no máximo estes segundos finais de um vídeo que caiu
 * bem no fim) e para o outro custa muito (todo episódio daquele arquivo terminaria em "parou de chegar",
 * sem passar para o próximo).
 */
export const END_SLACK_SECS = 10

/**
 * O vídeo foi mesmo até o fim? O mpv também diz "fim" (eof-reached) quando a fonte cai no meio: aí o
 * tempo fica longe da duração. Sem saber a duração, vale o que o mpv diz.
 */
export function reachedEnd(s: Pick<PlayerState, 'ended' | 'time' | 'duration'>): boolean {
  if (!s.ended) return false
  return s.duration == null || s.duration <= 0 || s.duration - s.time <= END_SLACK_SECS
}

/** Junta uma mudança de propriedade do mpv ao estado. */
export function applyProperty(s: PlayerState, name: string, data: unknown): PlayerState {
  switch (name) {
    case 'pause':
      return { ...s, paused: data === true }
    case 'time-pos': {
      const time = num(data)
      return time == null ? s : { ...s, time }
    }
    case 'duration':
      return { ...s, duration: num(data) }
    case 'paused-for-cache':
      return { ...s, buffering: data === true }
    case 'cache-buffering-state':
      return { ...s, bufferPercent: num(data) }
    case 'demuxer-cache-state':
      return { ...s, buffered: parseRanges(data) }
    case 'volume':
      return { ...s, volume: num(data) ?? s.volume }
    case 'mute':
      return { ...s, muted: data === true }
    case 'speed':
      return { ...s, speed: num(data) ?? s.speed }
    case 'sub-delay':
      return { ...s, subDelay: num(data) ?? 0 }
    case 'track-list':
      return { ...s, tracks: parseTracks(data) }
    case 'eof-reached':
      return { ...s, ended: data === true }
    case 'seeking':
      return { ...s, seeking: data === true }
    case 'chapter-list':
      return { ...s, chapters: parseChapters(data) }
    default:
      return s
  }
}

export type PlayerCommand =
  | { type: 'pause'; value: boolean }
  | { type: 'toggle-pause' }
  | { type: 'seek'; to: number }
  | { type: 'seek-by'; by: number }
  | { type: 'volume'; value: number }
  | { type: 'mute'; value: boolean }
  | { type: 'track'; kind: 'audio' | 'sub'; id: number | null }
  | { type: 'speed'; value: number }
  | { type: 'sub-delay'; value: number }
  /** depende do tamanho da tela e do vídeo: também é com o MpvController */
  | { type: 'fit'; value: Fit }
  /** são vários ajustes do mpv: quem trata é o MpvController */
  | { type: 'sub-style'; style: SubStyle }
  /** o vídeo parou de chegar: abrir de novo no ponto onde parou (também é com o MpvController) */
  | { type: 'retry' }

export const MAX_VOLUME = 130
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** O comando do mpv para um pedido da tela; null se o pedido não vale. */
export function mpvCommand(cmd: PlayerCommand): unknown[] | null {
  switch (cmd?.type) {
    case 'pause':
      return ['set_property', 'pause', cmd.value === true]
    case 'toggle-pause':
      return ['cycle', 'pause']
    case 'seek':
      return finite(cmd.to) ? ['seek', Math.max(0, cmd.to), 'absolute'] : null
    case 'seek-by':
      return finite(cmd.by) ? ['seek', cmd.by, 'relative+exact'] : null
    case 'volume':
      return finite(cmd.value) ? ['set_property', 'volume', Math.round(clamp(cmd.value, 0, MAX_VOLUME))] : null
    case 'mute':
      return ['set_property', 'mute', cmd.value === true]
    case 'track': {
      const prop = cmd.kind === 'audio' ? 'aid' : cmd.kind === 'sub' ? 'sid' : null
      if (!prop) return null
      if (cmd.id === null) return ['set_property', prop, 'no']
      return Number.isInteger(cmd.id) && cmd.id > 0 ? ['set_property', prop, cmd.id] : null
    }
    case 'speed':
      return finite(cmd.value) ? ['set_property', 'speed', clamp(cmd.value, 0.25, 3)] : null
    case 'sub-delay':
      return finite(cmd.value) ? ['set_property', 'sub-delay', Math.round(clamp(cmd.value, -30, 30) * 10) / 10] : null
    default:
      return null
  }
}

/** 75 → "1:15"; 3725 → "1:02:05" */
export function formatTime(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '--:--'
  const t = Math.floor(seconds)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = String(t % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

// Onde cada vídeo parou, para continuar dali na próxima vez (como no Stremio).

import { noteWrite } from './account/writes'

export const RESUME_KEY = 'aniradar:resume:v1'
/** Antes disso não vale a pena continuar: começa do início. */
export const MIN_RESUME = 30
/** Perto do fim conta como visto: a próxima vez começa do início. */
export const END_MARGIN = 0.95
export const MAX_ENTRIES = 300

interface Point {
  time: number
  duration: number | null
  at: number
}

function read(storage: Storage): Record<string, Point> {
  try {
    const data: unknown = JSON.parse(storage.getItem(RESUME_KEY) ?? '{}')
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, Point>) : {}
  } catch {
    return {}
  }
}

function write(storage: Storage, all: Record<string, Point>) {
  try {
    storage.setItem(RESUME_KEY, JSON.stringify(all))
    noteWrite(RESUME_KEY)
  } catch {
    // armazenamento cheio ou bloqueado: só não lembra a posição
  }
}

const nearEnd = (time: number, duration: number | null) => duration != null && duration > 0 && time >= duration * END_MARGIN

/** Segundo onde continuar, ou undefined para começar do início. */
export function resumePosition(key: string, storage: Storage = localStorage): number | undefined {
  const p = read(storage)[key]
  if (!p || typeof p.time !== 'number' || !Number.isFinite(p.time)) return undefined
  if (p.time < MIN_RESUME || nearEnd(p.time, p.duration)) return undefined
  return p.time
}

/**
 * Guarda a posição. No começo ou perto do fim ela volta a zero (a próxima vez começa do início), com
 * a hora: assim os outros aparelhos também sabem que este vídeo terminou.
 */
export function saveResume(
  key: string,
  time: number,
  duration: number | null,
  storage: Storage = localStorage,
  now = Date.now(),
) {
  const all = read(storage)
  if (time < MIN_RESUME || nearEnd(time, duration)) {
    if (!all[key] || all[key].time === 0) return
    all[key] = { time: 0, duration: null, at: Math.max(now, (all[key].at || 0) + 1) }
  } else {
    all[key] = { time, duration, at: Math.max(now, (all[key]?.at || 0) + 1) }
    const keys = Object.keys(all)
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => all[a].at - all[b].at)
      for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete all[k]
    }
  }
  write(storage, all)
}

/** Quantos segundos faltam no vídeo parado no meio; undefined sem posição ou sem duração. */
export function resumeLeft(key: string, storage: Storage = localStorage): number | undefined {
  const time = resumePosition(key, storage)
  const duration = read(storage)[key]?.duration
  if (time === undefined || typeof duration !== 'number' || !(duration > time)) return undefined
  return duration - time
}

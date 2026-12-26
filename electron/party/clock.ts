// O relógio da sala: de um ponto e um instante, cada um calcula onde o filme deve estar agora.
import type { PlayerState } from '../../src/lib/playerState.ts'

export interface Clock {
  paused: boolean
  /** segundo do filme no instante [at] */
  pos: number
  at: number
  speed: number
}

/** O tempo do mpv chega aos poucos: diferença menor que esta é só isso, e não um pulo. */
const DRIFT_SECS = 0.4

export const positionAt = (c: Clock, now: number): number => (c.paused ? c.pos : c.pos + ((now - c.at) / 1000) * c.speed)

type Host = Pick<PlayerState, 'paused' | 'time' | 'speed' | 'buffering' | 'started' | 'ended' | 'seeking'>

/** Acompanha o player de quem começou. Devolve o mesmo relógio enquanto ele segue valendo. */
export function follow(prev: Clock | null, s: Host, now: number): Clock {
  // o player dele está carregando: os outros esperam junto
  const paused = s.paused || s.buffering || !s.started || s.ended || s.seeking
  if (prev && prev.paused === paused && prev.speed === s.speed && Math.abs(positionAt(prev, now) - s.time) < DRIFT_SECS) return prev
  return { paused, pos: s.time, at: now, speed: s.speed }
}

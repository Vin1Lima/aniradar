import type { Clock } from '../clock.ts'
import type { Segment } from '../playlist.ts'

export function target(s: Clock, now: number): number
export function correction(diff: number, speed: number): { jump: boolean; rate: number }
export function nextSegment(segments: Segment[], buffered: [number, number][], pos: number): Segment | null

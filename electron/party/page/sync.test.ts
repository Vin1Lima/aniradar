import { expect, it } from 'vitest'
import { correction, nextSegment, target } from './sync.js'

const state = { paused: false, pos: 100, at: 10_000, speed: 1 }

it('calcula onde o filme deve estar', () => {
  expect(target(state, 12_000)).toBe(102)
  expect(target({ ...state, speed: 2 }, 12_000)).toBe(104)
  expect(target({ ...state, paused: true }, 12_000)).toBe(100)
})

it('perto: não mexe; um pouco fora: acelera ou segura; longe: pula', () => {
  expect(correction(0.02, 1)).toEqual({ jump: false, rate: 1 })
  expect(correction(-0.2, 1)).toEqual({ jump: false, rate: 1.05 })
  expect(correction(0.2, 1.5)).toEqual({ jump: false, rate: 1.5 * 0.95 })
  expect(correction(-3, 1)).toEqual({ jump: true, rate: 1 })
  expect(correction(3, 1)).toEqual({ jump: true, rate: 1 })
})

const segments = [0, 1, 2, 3].map((n) => ({ n, from: n * 2, to: n * 2 + 2 }))

it('baixa o primeiro pedaço que falta a partir do ponto atual', () => {
  expect(nextSegment(segments, [], 3)?.n).toBe(1)
  expect(nextSegment(segments, [[2, 4]], 3)?.n).toBe(2)
  // o fim de um pedaço quase nunca bate com o começo do outro
  expect(nextSegment(segments, [[2.03, 5.97]], 3)?.n).toBe(3)
  expect(nextSegment(segments, [[2, 8]], 3)).toBeNull()
  expect(nextSegment(segments, [], 50)).toBeNull()
})

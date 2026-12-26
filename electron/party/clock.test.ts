import { expect, it } from 'vitest'
import { INITIAL_STATE } from '../../src/lib/playerState'
import { follow, positionAt } from './clock'

const playing = { ...INITIAL_STATE, started: true, time: 100 }

it('tocando no ritmo, o relógio não muda', () => {
  const c = follow(null, playing, 1000)
  expect(c).toEqual({ paused: false, pos: 100, at: 1000, speed: 1 })
  expect(follow(c, { ...playing, time: 102.1 }, 3000)).toBe(c)
  expect(positionAt(c, 5000)).toBe(104)
})

it('pausar, pular e mudar a velocidade valem na hora', () => {
  const c = follow(null, playing, 1000)
  expect(follow(c, { ...playing, time: 101, paused: true }, 2000)).toMatchObject({ paused: true, pos: 101 })
  expect(follow(c, { ...playing, time: 500 }, 2000)).toMatchObject({ pos: 500, at: 2000 })
  const fast = follow(c, { ...playing, time: 101, speed: 2 }, 2000)
  expect(positionAt(fast, 3000)).toBe(103)
})

it('quem começou está carregando, ou o vídeo ainda não abriu: todos esperam', () => {
  expect(follow(null, { ...playing, buffering: true }, 0).paused).toBe(true)
  expect(follow(null, { ...playing, seeking: true }, 0).paused).toBe(true)
  expect(follow(null, { ...playing, ended: true }, 0).paused).toBe(true)
  expect(follow(null, INITIAL_STATE, 0).paused).toBe(true)
})

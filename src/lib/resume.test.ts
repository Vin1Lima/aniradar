import { beforeEach, expect, it } from 'vitest'
import { resumePosition, saveResume } from './resume'

beforeEach(() => localStorage.clear())

it('continua de onde parou', () => {
  saveResume('Duna', 754, 9300)
  expect(resumePosition('Duna')).toBe(754)
  expect(resumePosition('Outro')).toBeUndefined()
})

it('no começo ou perto do fim começa do zero', () => {
  saveResume('Duna', 754, 9300)
  saveResume('Duna', 9000, 9300)
  expect(resumePosition('Duna')).toBeUndefined()
  saveResume('Ep 1', 12, 1400)
  expect(resumePosition('Ep 1')).toBeUndefined()
})

it('dado estragado não quebra', () => {
  localStorage.setItem('aniradar:resume:v1', '{oops')
  expect(resumePosition('Duna')).toBeUndefined()
  saveResume('Duna', 100, null)
  expect(resumePosition('Duna')).toBe(100)
})

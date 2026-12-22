import { beforeEach, expect, it, vi } from 'vitest'
import { finishedAt, isFinished, RESUME_KEY, resumeFraction, resumePosition, saveResume } from './resume'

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

it('terminar o vídeo fica anotado com a hora, para valer nos outros aparelhos', () => {
  saveResume('Ep 1', 754, 1400, localStorage, 1000)
  saveResume('Ep 1', 1390, 1400, localStorage, 2000)
  const raw = () => JSON.parse(localStorage.getItem('aniradar:resume:v1')!)
  expect(raw()['Ep 1']).toEqual({ time: 0, duration: null, at: 2000, done: true })
  // e não é regravado a cada 5 s até o fim
  saveResume('Ep 1', 1395, 1400, localStorage, 7000)
  expect(raw()['Ep 1'].at).toBe(2000)
})

it('sabe se o vídeo terminou; recomeçar do início desfaz', () => {
  expect(isFinished('Ep 1')).toBe(false)
  saveResume('Ep 1', 754, 1400)
  expect(isFinished('Ep 1')).toBe(false)
  saveResume('Ep 1', 1390, 1400)
  expect(isFinished('Ep 1')).toBe(true)
  saveResume('Ep 1', 5, 1400)
  expect(isFinished('Ep 1')).toBe(false)
})

it('diz quando o vídeo terminou', () => {
  saveResume('a', 1430, 1440, localStorage, 5000)
  expect(finishedAt('a')).toBe(5000)
  saveResume('a', 60, 1440, localStorage, 6000)
  expect(finishedAt('a')).toBeUndefined()
  expect(finishedAt('nunca')).toBeUndefined()
})

it('diz quanto já foi visto', () => {
  saveResume('a', 720, 1440)
  expect(resumeFraction('a')).toBe(0.5)
  saveResume('b', 720, null)
  expect(resumeFraction('b')).toBeUndefined()
  saveResume('a', 1430, 1440)
  expect(resumeFraction('a')).toBeUndefined()
})

it('gravar a posição avisa as telas abertas', () => {
  const heard = vi.fn()
  const listen = (e: StorageEvent) => heard(e.key)
  window.addEventListener('storage', listen)
  saveResume('a', 720, 1440)
  window.removeEventListener('storage', listen)
  expect(heard.mock.calls).toEqual([[RESUME_KEY]])
})

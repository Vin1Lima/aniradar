import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearStored, KEEP_MS, readStored, writeStored } from './stored'

beforeEach(() => localStorage.clear())
afterEach(() => {
  delete window.aniradar
  vi.restoreAllMocks()
})

it('guarda e devolve na abertura seguinte', () => {
  writeStored('inicio:movie', [{ id: 'tt1' }], 1000)
  expect(readStored('inicio:movie', 2000)).toEqual([{ id: 'tt1' }])
  expect(readStored('outra', 2000)).toBeUndefined()
})

it('o que ficou velho demais não vale (e sai do aparelho)', () => {
  writeStored('temporada', [1], 1000)
  expect(readStored('temporada', 1000 + KEEP_MS + 1)).toBeUndefined()
  expect(Object.keys(localStorage).filter((k) => k.includes('temporada'))).toEqual([])
})

it('guarda só os mais recentes: os antigos dão lugar', () => {
  for (let i = 0; i < 14; i++) writeStored(`lista:${i}`, [i], 1000 + i)
  expect(readStored('lista:0', 2000)).toBeUndefined()
  expect(readStored('lista:3', 2000)).toBeUndefined()
  expect(readStored('lista:4', 2000)).toEqual([4])
  expect(readStored('lista:13', 2000)).toEqual([13])
})

it('na TV não guarda nem lê', () => {
  writeStored('inicio:movie', [1], 1000)
  window.aniradar = { desktop: true, platform: 'tv' } as typeof window.aniradar
  expect(readStored('inicio:movie', 2000)).toBeUndefined()
  writeStored('inicio:series', [2], 1000)
  delete window.aniradar
  expect(readStored('inicio:series', 2000)).toBeUndefined()
})

it('aparelho cheio ou conteúdo estragado não derruba o app', () => {
  localStorage.setItem('aniradar:guardado:v1:quebrado', '{nao é json')
  expect(readStored('quebrado', 1000)).toBeUndefined()
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('cheio', 'QuotaExceededError')
  })
  expect(() => writeStored('inicio:movie', [1], 1000)).not.toThrow()
})

it('limpar tira só o que é desta gaveta', () => {
  localStorage.setItem('aniradar:addons:v1', '[]')
  writeStored('inicio:movie', [1], 1000)
  clearStored()
  expect(readStored('inicio:movie', 2000)).toBeUndefined()
  expect(localStorage.getItem('aniradar:addons:v1')).toBe('[]')
})

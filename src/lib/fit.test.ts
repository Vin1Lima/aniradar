import { expect, it } from 'vitest'
import { cleanFit, hasBars, nextFit, panscan, readFit, saveFit } from './fit'

const UW = 3440 / 1440
const HD = 16 / 9

it('16:9 em tela 21:9: enche a tela toda, ou fica no meio do caminho', () => {
  expect(panscan('whole', UW, HD)).toBe(0)
  expect(panscan('fill', UW, HD)).toBe(1)
  expect(panscan('wide', UW, HD)).toBe(0.5)
  for (const screen of [2560 / 1080, 3840 / 1600]) expect(panscan('fill', screen, HD)).toBeCloseTo(1, 2)
})

it('nunca corta demais: 32:9 e série em 4:3 param antes de encher', () => {
  // 16:9 em 32:9 encheria com o dobro do tamanho; amplia 1,35
  expect(panscan('fill', 32 / 9, HD)).toBe(0.35)
  const zoom = 1 + panscan('fill', UW, 4 / 3) * (UW / (4 / 3) - 1)
  expect(zoom).toBeCloseTo(1.35, 2)
})

it('filme largo em tela comum também enche; sem faixas, nada muda', () => {
  expect(panscan('fill', HD, 2.39)).toBeGreaterThan(0.99)
  expect(panscan('fill', HD, HD)).toBe(0)
  expect(hasBars(HD, HD)).toBe(false)
  // diferença que ninguém vê (1366x768)
  expect(hasBars(1366 / 768, HD)).toBe(false)
  expect(hasBars(16 / 10, HD)).toBe(true)
})

it('passa pelas três e guarda a escolha neste aparelho', () => {
  expect(nextFit('whole')).toBe('wide')
  expect(nextFit('fill')).toBe('whole')
  expect(cleanFit('x; quit')).toBe('whole')
  localStorage.clear()
  expect(readFit(localStorage)).toBe('whole')
  saveFit(localStorage, 'fill')
  expect(readFit(localStorage)).toBe('fill')
})

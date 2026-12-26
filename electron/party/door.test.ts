import { expect, it } from 'vitest'
import { Door, MAX_ASKING } from './door'

const numberOf = (d: Door, group: string, at = 0) => {
  const r = d.ask(group, at)
  if (typeof r !== 'object') throw new Error(`esperava um número, veio ${r}`)
  return r.wait
}

it('ninguém entra sem a resposta de quem começou; o número é o mesmo até lá', () => {
  const d = new Door()
  const n = numberOf(d, 'grupo-a')
  expect(n).toBeGreaterThanOrEqual(1000)
  expect(n).toBeLessThanOrEqual(9999)
  expect(numberOf(d, 'grupo-a', 1000)).toBe(n)
  expect(d.isIn('grupo-a')).toBe(false)
  expect(d.asking(1000)).toEqual([n])
  d.answer(n, true)
  expect(d.ask('grupo-a', 2000)).toBe('in')
  expect(d.isIn('grupo-a')).toBe(true)
  expect(d.asking(2000)).toEqual([])
})

it('aceitar uma atividade não abre para outra, e recusada não volta a pedir', () => {
  const d = new Door()
  const a = numberOf(d, 'grupo-a')
  const b = numberOf(d, 'grupo-b')
  expect(a).not.toBe(b)
  d.answer(a, true)
  d.answer(b, false)
  expect(d.isIn('grupo-b')).toBe(false)
  expect(d.ask('grupo-b', 0)).toBe('refused')
  expect(d.asking(0)).toEqual([])
})

it('número que não existe não faz nada; quem desistiu some da lista', () => {
  const d = new Door()
  const n = numberOf(d, 'grupo-a')
  d.answer(n + 1, true)
  expect(d.isIn('grupo-a')).toBe(false)
  expect(d.asking(60_000)).toEqual([])
  d.answer(n, true)
  expect(d.isIn('grupo-a')).toBe(false)
})

it('identificador estranho ou gente demais pedindo: não entra na fila', () => {
  const d = new Door()
  expect(d.ask('', 0)).toBe('refused')
  expect(d.ask('<script>', 0)).toBe('refused')
  for (let i = 0; i < MAX_ASKING; i++) numberOf(d, `grupo-${i}`)
  expect(d.ask('mais-um', 0)).toBe('full')
  expect(d.asking(0)).toHaveLength(MAX_ASKING)
})

it('a chave do link entra direto, só vale nesta sala e não é fácil de adivinhar', () => {
  const d = new Door()
  expect(d.key).toMatch(/^[\w-]{22,}$/)
  expect(d.isIn(d.key)).toBe(true)
  expect(d.ask(d.key, 0)).toBe('in')
  expect(d.asking(0)).toEqual([])
  const other = new Door()
  expect(other.key).not.toBe(d.key)
  expect(other.isIn(d.key)).toBe(false)
})

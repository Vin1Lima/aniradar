import { expect, it } from 'vitest'
import { formatCountdown } from './time'

it('dias e horas', () => expect(formatCountdown(2 * 86400 + 4 * 3600 + 59)).toBe('2d 4h'))
it('horas e minutos', () => expect(formatCountdown(3 * 3600 + 12 * 60)).toBe('3h 12m'))
it('só minutos', () => expect(formatCountdown(12 * 60 + 5)).toBe('12m'))
it('zero ou negativo é agora', () => {
  expect(formatCountdown(0)).toBe('agora')
  expect(formatCountdown(-50)).toBe('agora')
})
it('menos de um minuto é 1m', () => expect(formatCountdown(30)).toBe('1m'))

import { expect, it } from 'vitest'
import type { Airing } from '../api/types'
import { makeMedia } from '../test/fixtures'
import { groupByDay } from './schedule'

const at = (d: Date) => Math.floor(d.getTime() / 1000)
const airing = (date: Date, episode = 1): Airing => ({ episode, airingAt: at(date), media: makeMedia() })

const now = new Date(2026, 11, 20, 10, 0) // domingo, 20/12/2026 10:00 local

it('agrupa em 7 dias com rótulos', () => {
  const days = groupByDay(
    [airing(new Date(2026, 11, 20, 22, 0), 5), airing(new Date(2026, 11, 21, 1, 30), 6)],
    now,
  )
  expect(days).toHaveLength(7)
  expect(days[0].label).toBe('Hoje')
  expect(days[0].items.map((a) => a.episode)).toEqual([5])
  expect(days[1].label).toBe('Amanhã')
  expect(days[1].items.map((a) => a.episode)).toEqual([6])
  expect(days[2].label).toBe('Terça-feira')
  expect(days[2].items).toEqual([])
})

it('ignora episódios fora da semana', () => {
  const days = groupByDay([airing(new Date(2026, 11, 27, 12, 0))], now)
  expect(days.every((d) => d.items.length === 0)).toBe(true)
})

import { describe, expect, it } from 'vitest'
import { currentSeason, seasonLabel } from './season'

describe('currentSeason', () => {
  it('dezembro é outono do mesmo ano', () => {
    expect(currentSeason(new Date(2026, 11, 20))).toEqual({ season: 'FALL', year: 2026 })
  })
  it('janeiro é inverno', () => {
    expect(currentSeason(new Date(2027, 0, 5))).toEqual({ season: 'WINTER', year: 2027 })
  })
  it('julho é verão', () => {
    expect(currentSeason(new Date(2026, 6, 1))).toEqual({ season: 'SUMMER', year: 2026 })
  })
  it('abril é primavera', () => {
    expect(currentSeason(new Date(2026, 3, 1))).toEqual({ season: 'SPRING', year: 2026 })
  })
})

describe('seasonLabel', () => {
  it('traduz para português', () => {
    expect(seasonLabel('FALL', 2026)).toBe('Outono 2026')
    expect(seasonLabel('WINTER', 2027)).toBe('Inverno 2027')
  })
})

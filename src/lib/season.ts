export type Season = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL'

const BY_QUARTER: Season[] = ['WINTER', 'SPRING', 'SUMMER', 'FALL']

const LABELS: Record<Season, string> = {
  WINTER: 'Inverno',
  SPRING: 'Primavera',
  SUMMER: 'Verão',
  FALL: 'Outono',
}

export function currentSeason(date: Date): { season: Season; year: number } {
  return { season: BY_QUARTER[Math.floor(date.getMonth() / 3)], year: date.getFullYear() }
}

export function seasonLabel(season: Season, year: number): string {
  return `${LABELS[season]} ${year}`
}

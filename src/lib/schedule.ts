import type { Airing } from '../api/types'

export interface ScheduleDay {
  date: Date
  label: string
  items: Airing[]
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function groupByDay(airings: Airing[], now: Date): ScheduleDay[] {
  const days: ScheduleDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const label =
      i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : capitalize(date.toLocaleDateString('pt-BR', { weekday: 'long' }))
    days.push({ date, label, items: [] })
  }
  for (const a of airings) {
    const d = new Date(a.airingAt * 1000)
    const day = days.find(
      (x) =>
        x.date.getFullYear() === d.getFullYear() &&
        x.date.getMonth() === d.getMonth() &&
        x.date.getDate() === d.getDate(),
    )
    day?.items.push(a)
  }
  for (const day of days) day.items.sort((a, b) => a.airingAt - b.airingAt)
  return days
}

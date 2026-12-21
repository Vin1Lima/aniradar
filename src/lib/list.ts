export type Status = 'WATCHING' | 'PLANNING' | 'COMPLETED' | 'PAUSED' | 'DROPPED'

export const STATUSES: Status[] = ['WATCHING', 'PLANNING', 'COMPLETED', 'PAUSED', 'DROPPED']

export const STATUS_LABEL: Record<Status, string> = {
  WATCHING: 'Assistindo',
  PLANNING: 'Planejo assistir',
  COMPLETED: 'Completo',
  PAUSED: 'Pausado',
  DROPPED: 'Larguei',
}

export interface ListEntry {
  id: number
  title: string
  cover: string
  status: Status
  progress: number
  score: number | null
  totalEpisodes: number | null
  updatedAt: number
}

export type AnimeList = Record<number, ListEntry>

export const STORAGE_KEY = 'aniradar:list:v1'

function isListEntry(v: unknown, key: string): v is ListEntry {
  if (!v || typeof v !== 'object') return false
  const e = v as Record<string, unknown>
  const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x)
  return (
    isNum(e.id) &&
    String(e.id) === key &&
    STATUSES.includes(e.status as Status) &&
    Number.isInteger(e.progress) &&
    (e.progress as number) >= 0 &&
    typeof e.title === 'string' &&
    typeof e.cover === 'string' &&
    (e.score === null || isNum(e.score)) &&
    (e.totalEpisodes === null || isNum(e.totalEpisodes)) &&
    isNum(e.updatedAt)
  )
}

export function loadList(storage: Storage): AnimeList {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const list: AnimeList = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (isListEntry(value, key)) list[value.id] = value
    }
    return list
  } catch {
    return {}
  }
}

export function saveList(storage: Storage, list: AnimeList): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(list))
}

export function upsertEntry(
  list: AnimeList,
  entry: Omit<ListEntry, 'updatedAt'>,
  now = Date.now(),
): AnimeList {
  return { ...list, [entry.id]: { ...entry, updatedAt: now } }
}

export function removeEntry(list: AnimeList, id: number): AnimeList {
  const next = { ...list }
  delete next[id]
  return next
}

export function incrementProgress(list: AnimeList, id: number, now = Date.now()): AnimeList {
  const e = list[id]
  if (!e) return list
  const total = e.totalEpisodes
  const progress = total == null ? e.progress + 1 : Math.min(e.progress + 1, total)
  let status = e.status
  if (total != null && progress >= total) status = 'COMPLETED'
  else if (status === 'PLANNING') status = 'WATCHING'
  return { ...list, [id]: { ...e, progress, status, updatedAt: now } }
}

export function progressLabel(e: ListEntry): string {
  return `Ep ${e.progress} de ${e.totalEpisodes ?? '?'}`
}

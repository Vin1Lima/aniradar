import { noteWrite } from './account/writes'
export type Status = 'WATCHING' | 'PLANNING' | 'COMPLETED' | 'PAUSED' | 'DROPPED'

export const STATUSES: Status[] = ['WATCHING', 'PLANNING', 'COMPLETED', 'PAUSED', 'DROPPED']

export const STATUS_LABEL: Record<Status, string> = {
  WATCHING: 'Assistindo',
  PLANNING: 'Planejo assistir',
  COMPLETED: 'Completo',
  PAUSED: 'Pausado',
  DROPPED: 'Larguei',
}

/** Filme ou série (pelo IMDb); sem `kind`, a entrada é um anime (pelo AniList). */
export type TitleKind = 'movie' | 'series'

export interface ListEntry {
  /** número do anime no AniList, ou "tt…" do IMDb para filmes e séries */
  id: number | string
  kind?: TitleKind
  title: string
  cover: string
  status: Status
  progress: number
  score: number | null
  totalEpisodes: number | null
  updatedAt: number
}

/** A lista: animes, filmes e séries, pela chave `String(id)`. */
export type AnimeList = Record<string, ListEntry>

export const isAnime = (e: ListEntry): e is ListEntry & { id: number } => e.kind === undefined

/** Página do item no app. */
export function entryLink(e: ListEntry): string {
  return e.kind ? `/titulo/${e.kind}/${e.id}` : `/anime/${e.id}`
}

export const STORAGE_KEY = 'aniradar:list:v1'

function isListEntry(v: unknown, key: string): v is ListEntry {
  if (!v || typeof v !== 'object') return false
  const e = v as Record<string, unknown>
  const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x)
  const idOk =
    e.kind === undefined
      ? isNum(e.id)
      : (e.kind === 'movie' || e.kind === 'series') && typeof e.id === 'string' && /^tt\d+$/.test(e.id)
  return (
    idOk &&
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
      if (isListEntry(value, key)) list[key] = value
    }
    return list
  } catch {
    return {}
  }
}

export function saveList(storage: Storage, list: AnimeList): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(list))
  noteWrite(STORAGE_KEY)
}

export function upsertEntry(
  list: AnimeList,
  entry: Omit<ListEntry, 'updatedAt'>,
  now = Date.now(),
): AnimeList {
  return { ...list, [String(entry.id)]: { ...entry, updatedAt: now } }
}

export function removeEntry(list: AnimeList, id: number | string): AnimeList {
  const next = { ...list }
  delete next[String(id)]
  return next
}

export function incrementProgress(list: AnimeList, id: number | string, now = Date.now()): AnimeList {
  const key = String(id)
  const e = list[key]
  if (!e) return list
  const total = e.totalEpisodes
  const progress = total == null ? e.progress + 1 : Math.min(e.progress + 1, total)
  let status = e.status
  if (total != null && progress >= total) status = 'COMPLETED'
  else if (status === 'PLANNING') status = 'WATCHING'
  return { ...list, [key]: { ...e, progress, status, updatedAt: now } }
}

export function progressLabel(e: ListEntry): string {
  if (e.kind === 'movie') return e.status === 'COMPLETED' ? 'Filme · visto' : 'Filme'
  return `Ep ${e.progress} de ${e.totalEpisodes ?? '?'}`
}

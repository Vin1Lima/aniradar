import { useCallback, useSyncExternalStore } from 'react'
import {
  incrementProgress,
  loadList,
  removeEntry,
  saveList,
  STORAGE_KEY,
  upsertEntry,
  type AnimeList,
  type ListEntry,
} from './list'

const listeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cached: AnimeList = {}
let memoryOnly: AnimeList | null = null

const EMPTY: AnimeList = {}

function read(): AnimeList {
  if (memoryOnly) return memoryOnly
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return EMPTY // navegador bloqueou o armazenamento do site
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = loadList(localStorage)
  }
  return cached
}

function write(next: AnimeList) {
  try {
    saveList(localStorage, next)
    memoryOnly = null
  } catch {
    // armazenamento cheio ou bloqueado: mantém só em memória
    memoryOnly = next
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** Muda a lista fora de um componente; devolver a mesma lista não grava nada. */
export function updateList(change: (list: AnimeList) => AnimeList): void {
  const now = read()
  const next = change(now)
  if (next !== now) write(next)
}

export function useList() {
  const list = useSyncExternalStore(subscribe, read)
  const upsert = useCallback((e: Omit<ListEntry, 'updatedAt'>) => write(upsertEntry(read(), e)), [])
  const increment = useCallback((id: number | string) => write(incrementProgress(read(), id)), [])
  const remove = useCallback((id: number | string) => write(removeEntry(read(), id)), [])
  return { list, upsert, increment, remove }
}

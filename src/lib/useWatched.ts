import { useSyncExternalStore } from 'react'
import { RESUME_KEY } from './resume'
import { loadWatched, WATCHED_KEY, type WatchedMap } from './watched'

let cachedRaw: string | null | undefined
let cached: WatchedMap = {}
let version = 0

/** muda quando o registro ou as posições mudam (o "faltam N min" depende das duas) */
function snapshot(): number {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(WATCHED_KEY) + '|' + localStorage.getItem(RESUME_KEY)
  } catch {
    // armazenamento bloqueado: fica o que já tinha
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = loadWatched(localStorage)
    version++
  }
  return version
}

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === WATCHED_KEY || e.key === RESUME_KEY || e.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/** Os títulos assistidos, atualizados quando outro episódio toca ou a conta traz os de outro aparelho. */
export function useWatched(): WatchedMap {
  useSyncExternalStore(subscribe, snapshot)
  return cached
}

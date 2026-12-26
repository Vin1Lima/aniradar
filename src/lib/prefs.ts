// Preferências de quem assiste, guardadas neste aparelho e na conta (tipo "prefs").
import { useCallback, useSyncExternalStore } from 'react'
import { noteWrite } from './account/writes'
import { cleanSubStyle } from './subStyle'
import type { SubStyle } from './subStyle'

export const PREFS_KEY = 'aniradar:prefs:v1'

export interface Prefs {
  /** escolher a versão dublada em português e começar no áudio em português */
  ptDub?: boolean
  /** aparência da legenda; ausente: a de sempre */
  sub?: SubStyle
  /** pular aberturas e recapitulações sem perguntar */
  skipAuto?: boolean
  /** mostrar "Assistir no Discord" no player do PC */
  discord?: boolean
  /** Application ID do aplicativo da pessoa no Discord */
  discordApp?: string
}

const EMPTY: Prefs = {}

export function readPrefs(storage: Storage): Prefs {
  try {
    const raw = storage.getItem(PREFS_KEY)
    const data: unknown = raw ? JSON.parse(raw) : null
    if (!data || typeof data !== 'object' || Array.isArray(data)) return EMPTY
    // o que esta versão não conhece fica: a conta pode vir de um app mais novo
    const { ptDub, skipAuto, discord, discordApp, sub, ...rest } = data as Record<string, unknown>
    const known = {
      ...(typeof ptDub === 'boolean' ? { ptDub } : {}),
      ...(typeof skipAuto === 'boolean' ? { skipAuto } : {}),
      ...(typeof discord === 'boolean' ? { discord } : {}),
      ...(typeof discordApp === 'string' && /^\d{17,20}$/.test(discordApp) ? { discordApp } : {}),
    }
    return withSubStyle({ ...rest, ...known }, cleanSubStyle(sub))
  } catch {
    return EMPTY
  }
}

/** Troca a aparência da legenda; sem nenhuma escolha, o campo some. */
export function withSubStyle(prefs: Prefs, style: SubStyle): Prefs {
  const next = { ...prefs }
  delete next.sub
  return Object.keys(style).length ? { ...next, sub: style } : next
}

/** Grava, avisa a sincronização da conta e as telas abertas. */
export function savePrefs(storage: Storage, prefs: Prefs): void {
  try {
    storage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // armazenamento cheio ou bloqueado: a opção vale só até fechar o app
    memoryOnly = prefs
  }
  noteWrite(PREFS_KEY)
  if (typeof window !== 'undefined') window.dispatchEvent(new StorageEvent('storage', { key: PREFS_KEY }))
}

let memoryOnly: Prefs | null = null
let cachedRaw: string | null | undefined
let cached: Prefs = EMPTY

function read(): Prefs {
  if (memoryOnly) return memoryOnly
  let raw: string | null
  try {
    raw = localStorage.getItem(PREFS_KEY)
  } catch {
    return EMPTY
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = readPrefs(localStorage)
  }
  return cached
}

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === PREFS_KEY || e.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export function usePrefs(): [Prefs, (next: Prefs) => void] {
  const prefs = useSyncExternalStore(subscribe, read)
  const save = useCallback((next: Prefs) => savePrefs(localStorage, next), [])
  return [prefs, save]
}

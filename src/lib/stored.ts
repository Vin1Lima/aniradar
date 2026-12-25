// O que o app guarda no aparelho entre uma abertura e outra: as listas do Início e dos catálogos.
// Ao abrir, a tela já mostra a última versão guardada e troca pela nova quando ela chega.
// Na TV não: ela tem pouca memória para isso, e lá cada tela é pedida de novo.
import { isTv } from './desktop'

const PREFIX = 'aniradar:guardado:v1:'
/** quando cada lista foi guardada, para saber quem é o mais antigo sem abrir todas */
const INDEX = `${PREFIX}indice`
/** mais velho que isto não vale mostrar */
export const KEEP_MS = 3 * 24 * 60 * 60 * 1000
/** uma lista tem umas dezenas de KB: com dez, o espaço do aparelho segue folgado */
const MAX = 10

function index(): Record<string, number> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(INDEX) ?? '{}')
    return all && typeof all === 'object' ? (all as Record<string, number>) : {}
  } catch {
    return {}
  }
}

function drop(key: string, all: Record<string, number>) {
  delete all[key]
  localStorage.removeItem(PREFIX + key)
}

/** A lista guardada com este nome, se ainda vale. */
export function readStored<T>(key: string, now = Date.now()): T | undefined {
  if (isTv()) return undefined
  try {
    const all = index()
    const at = all[key]
    const raw = localStorage.getItem(PREFIX + key)
    if (typeof at !== 'number' || raw === null) return undefined
    if (now - at > KEEP_MS) {
      drop(key, all)
      localStorage.setItem(INDEX, JSON.stringify(all))
      return undefined
    }
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

/** Guarda a lista para a próxima abertura; se não couber, fica sem guardar. */
export function writeStored(key: string, data: unknown, now = Date.now()): void {
  if (isTv()) return
  try {
    const all = index()
    all[key] = now
    const oldest = Object.keys(all).sort((a, b) => all[a] - all[b])
    for (const old of oldest.slice(0, Math.max(0, oldest.length - MAX))) drop(old, all)
    localStorage.setItem(PREFIX + key, JSON.stringify(data))
    localStorage.setItem(INDEX, JSON.stringify(all))
  } catch {
    // aparelho cheio ou armazenamento bloqueado: a próxima abertura só não mostra nada antes de carregar
    try {
      clearStored()
    } catch {
      // nem apagar dá: segue sem guardar
    }
  }
}

export function clearStored(): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key)
}

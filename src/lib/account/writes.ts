// Barramento das gravações locais que valem para a conta: cada módulo que grava lista, posições,
// add-ons ou feeds avisa aqui, e a sincronização manda para o Supabase. Sem imports do app, para
// qualquer módulo poder avisar sem criar ciclo.

const listeners = new Set<(key: string) => void>()
let applying = 0

/** Avisa que a chave foi gravada neste computador. */
export function noteWrite(key: string): void {
  if (applying > 0) return
  listeners.forEach((l) => l(key))
}

export function onWrite(listener: (key: string) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Roda `fn` sem avisar: é a conta escrevendo aqui o que veio do servidor. */
export function applyingRemote<T>(fn: () => T): T {
  applying++
  try {
    return fn()
  } finally {
    applying--
  }
}

export const isApplyingRemote = () => applying > 0

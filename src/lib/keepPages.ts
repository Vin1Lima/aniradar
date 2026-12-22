// Catálogo: ao abrir um título e voltar, as páginas já carregadas e a altura da rolagem voltam
// como estavam. Fica só na memória, uma lista por tela.
import { useLayoutEffect, useRef, useState } from 'react'
import { useNavigationType } from 'react-router-dom'

const KEEP_MS = 30 * 60 * 1000

interface Kept {
  key: string
  state: unknown
  scroll: number
  at: number
}

const kept = new Map<string, Kept>()

export function clearKept() {
  kept.clear()
}

/**
 * O que [page] mostrava com os mesmos filtros ([key]), se a pessoa voltou para ela; vindo do menu, nada.
 */
export function useKept<T>(page: string, key: string): T | null {
  const type = useNavigationType()
  const [found] = useState(() => {
    const k = kept.get(page)
    return type === 'POP' && k?.key === key && Date.now() - k.at < KEEP_MS ? k : null
  })
  // antes de pintar: a tela não pisca no topo
  useLayoutEffect(() => {
    if (found) window.scrollTo(0, found.scroll)
  }, [found])
  return found ? (found.state as T) : null
}

/** Guarda o que está na tela quando ela fecha. [state] nulo: nada que valha guardar. */
export function useKeep<T>(page: string, key: string, state: T | null) {
  const latest = useRef({ key, state })
  useLayoutEffect(() => {
    latest.current = { key, state }
  })
  useLayoutEffect(
    () => () => {
      const now = latest.current
      if (now.state === null) kept.delete(page)
      else kept.set(page, { ...now, scroll: window.scrollY, at: Date.now() })
    },
    [page],
  )
}

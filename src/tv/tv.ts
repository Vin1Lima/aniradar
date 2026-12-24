import { createContext, useContext } from 'react'
import type { TvStore } from './bridge'
import type { Focus } from './focus'
import type { Keys } from './keys'

/** O que as telas da TV precisam do aparelho. */
export interface Tv {
  store: TvStore
  keys: Keys
  focus: Focus
  /** true: a tela não apaga nem entra o protetor (vídeo tocando) */
  awake(on: boolean): void
  /** fecha o aplicativo */
  exit(): void
}

export const TvContext = createContext<Tv | null>(null)

export function useTv(): Tv {
  const tv = useContext(TvContext)
  if (!tv) throw new Error('Fora da TV')
  return tv
}

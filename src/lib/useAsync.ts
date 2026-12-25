import { useCallback, useEffect, useState } from 'react'
import { readStored, writeStored } from './stored'

/**
 * [keep]: nome para guardar o resultado no aparelho entre uma abertura e outra (ver stored.ts). Com ele a tela
 * já abre mostrando a última versão guardada e troca pela nova quando ela chega; se a nova não chegar
 * (sem internet), a guardada fica na tela em vez do erro.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], keep?: string) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>(() => ({
    data: keep ? readStored<T>(keep) : undefined,
    loading: true,
  }))
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    const stored = keep ? readStored<T>(keep) : undefined
    setState((s) => ({ data: stored ?? s.data, loading: true }))
    fn().then(
      (data) => {
        if (keep) writeStored(keep, data)
        if (alive) setState({ data, loading: false })
      },
      (error: Error) => alive && setState(stored !== undefined ? { data: stored, loading: false } : { error, loading: false }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])

  const retry = useCallback(() => setAttempt((a) => a + 1), [])
  return { ...state, retry }
}

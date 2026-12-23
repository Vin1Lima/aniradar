import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const PAUSE_MS = 400

/**
 * O campo de busca de um catálogo. Quem manda é o endereço (`?q=`): o que a pessoa digita vai para
 * ele depois de uma pausa, e quando ele muda por fora (o clique no menu, o Voltar) o campo acompanha.
 */
export function useSearchText() {
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const [text, setText] = useState(search)
  /** a última busca que saiu do campo: se o endereço diz outra, ele mudou por fora */
  const sent = useRef(search)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // o setParams parte dos filtros de quando foi criado: na pausa, algum pode ter mudado
  const latest = useRef(setParams)
  useEffect(() => {
    latest.current = setParams
  })

  useEffect(() => {
    if (search === sent.current) return
    sent.current = search
    clearTimeout(timer.current)
    setText(search)
  }, [search])
  useEffect(() => () => clearTimeout(timer.current), [])

  const type = useCallback((value: string) => {
    setText(value)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const q = value.trim()
      if (q === sent.current) return
      sent.current = q
      latest.current(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (q) next.set('q', q)
          else next.delete('q')
          return next
        },
        { replace: true },
      )
    }, PAUSE_MS)
  }, [])

  return { text, search, type }
}

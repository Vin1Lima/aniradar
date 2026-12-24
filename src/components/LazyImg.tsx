import { useEffect, useRef, useState } from 'react'

/** o quanto antes de aparecer a imagem já é pedida */
const AHEAD = '300px 600px'
const NEXT = 3
const waiting = new Map<Element, () => void>()
let watcher: IntersectionObserver | null = null

/** Um vigia só para a página toda: um por capa pesaria nas TVs. */
function whenNear(el: Element, show: () => void): () => void {
  if (!watcher) {
    watcher = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          waiting.get(e.target)?.()
          // a folga não vale para o lado, dentro de uma linha que rola: pede também as próximas dela
          const row = e.target.closest('.row-scroll')
          if (!row) continue
          const all = Array.prototype.slice.call(row.querySelectorAll('img')) as Element[]
          const at = all.indexOf(e.target)
          for (const next of all.slice(at + 1, at + 1 + NEXT)) waiting.get(next)?.()
        }
      },
      { rootMargin: AHEAD },
    )
  }
  const own = watcher
  waiting.set(el, show)
  own.observe(el)
  return () => {
    waiting.delete(el)
    own.unobserve(el)
  }
}

/** Imagem que só é baixada perto de aparecer, também nas TVs até 2020, que ignoram o loading="lazy". */
export default function LazyImg({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const [near, setNear] = useState(() => 'loading' in HTMLImageElement.prototype || typeof IntersectionObserver !== 'function')
  useEffect(() => {
    if (!near && ref.current) return whenNear(ref.current, () => setNear(true))
  }, [near])
  return <img ref={ref} className={className} src={near ? src : undefined} alt="" loading="lazy" decoding="async" />
}

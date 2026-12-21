import { useEffect, useState } from 'react'
import { getMalAnime, malUrl } from '../api/jikan'
import type { MalAnime } from '../api/jikan'

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '')} mi`
  if (n >= 1_000) return `${Math.round(n / 1000)} mil`
  return String(n)
}

/** Link para o MAL e, se o Jikan responder, a nota de lá. Falha do Jikan não aparece. */
export default function MalScore({ idMal }: { idMal: number }) {
  const [mal, setMal] = useState<MalAnime | null>(null)

  useEffect(() => {
    let alive = true
    setMal(null)
    getMalAnime(idMal).then(
      (data) => alive && setMal(data),
      () => {},
    )
    return () => {
      alive = false
    }
  }, [idMal])

  const parts = mal
    ? [
        mal.score != null ? `MAL ★ ${mal.score.toFixed(1).replace('.', ',')}` : null,
        mal.rank != null ? `#${mal.rank.toLocaleString('pt-BR')}` : null,
        mal.members != null ? `${compact(mal.members)} membros` : null,
      ].filter(Boolean)
    : []

  return (
    <div className="mal-score">
      {parts.length > 0 && <span>{parts.join(' · ')}</span>}
      <a href={mal?.url ?? malUrl(idMal)} target="_blank" rel="noopener noreferrer">
        Ver no MyAnimeList ↗
      </a>
    </div>
  )
}

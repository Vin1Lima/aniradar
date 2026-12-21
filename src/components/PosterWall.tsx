import { useEffect, useState } from 'react'
import { browseAnime } from '../api/anilist'
import { getCatalog } from '../api/cinemeta'

// cores de espera enquanto as capas chegam (ou sem internet)
const TILES = ['#26215c', '#4a1b0c', '#04342c', '#412402', '#042c53', '#4b1528', '#2c2c2c', '#3c3489']
const COUNT = 40

/** Parede de capas em alta, bem apagada, atrás da tela de entrada. */
export default function PosterWall() {
  const [posters, setPosters] = useState<string[]>([])

  useEffect(() => {
    let alive = true
    void Promise.allSettled([
      browseAnime({ sort: 'POPULARITY_DESC' }, 1),
      getCatalog('movie'),
      getCatalog('series'),
    ]).then(([anime, movies, series]) => {
      if (!alive) return
      const lists = [
        anime.status === 'fulfilled' ? anime.value.media.map((m) => m.coverImage.large) : [],
        movies.status === 'fulfilled' ? movies.value.flatMap((t) => (t.poster ? [t.poster] : [])) : [],
        series.status === 'fulfilled' ? series.value.flatMap((t) => (t.poster ? [t.poster] : [])) : [],
      ]
      // intercala anime, filme e série
      const mixed: string[] = []
      for (let i = 0; mixed.length < COUNT && lists.some((l) => i < l.length); i++) {
        for (const l of lists) if (l[i] && mixed.length < COUNT) mixed.push(l[i])
      }
      setPosters(mixed)
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="poster-wall" aria-hidden>
      {Array.from({ length: COUNT }, (_, i) => (
        <div key={i} className="poster-wall-tile" style={{ background: TILES[i % TILES.length] }}>
          {posters[i] && <img src={posters[i]} alt="" loading="lazy" decoding="async" />}
        </div>
      ))}
    </div>
  )
}

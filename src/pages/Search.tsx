import { useEffect, useState } from 'react'
import { GENRES, searchAnime } from '../api/anilist'
import AnimeCard from '../components/AnimeCard'
import ErrorBox from '../components/ErrorBox'
import { displayTitle } from '../lib/text'
import { useAsync } from '../lib/useAsync'

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export default function Search() {
  const [text, setText] = useState('')
  const [genre, setGenre] = useState('')
  const [yearText, setYearText] = useState('')
  const search = useDebounced(text, 400)
  const yearNum = Number(yearText)
  const year = Number.isInteger(yearNum) && yearNum >= 1940 && yearNum <= 2100 ? yearNum : undefined

  const q = useAsync(() => searchAnime({ search, genre, year }), [search, genre, year])

  return (
    <div className="page">
      <h1 className="page-title">Buscar</h1>
      <div className="filters">
        <input
          type="search"
          placeholder="Nome do anime…"
          aria-label="Nome do anime"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
        />
        <select aria-label="Gênero" value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">Todos os gêneros</option>
          {GENRES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <input
          type="number"
          placeholder="Ano"
          aria-label="Ano"
          min={1940}
          max={2100}
          value={yearText}
          onChange={(e) => setYearText(e.target.value)}
        />
      </div>

      {q.error ? (
        <ErrorBox error={q.error} onRetry={q.retry} />
      ) : !q.data ? (
        <p className="hint">Carregando…</p>
      ) : q.data.length === 0 ? (
        <p className="hint">Nenhum anime encontrado.</p>
      ) : (
        <div className="grid" style={{ opacity: q.loading ? 0.6 : 1 }}>
          {q.data.map((m) => (
            <AnimeCard
              key={m.id}
              id={m.id}
              title={displayTitle(m.title)}
              cover={m.coverImage.large}
              subtitle={[m.seasonYear, m.averageScore ? `★ ${m.averageScore}%` : null].filter(Boolean).join(' · ')}
            />
          ))}
        </div>
      )}
    </div>
  )
}

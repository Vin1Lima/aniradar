import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GENRE_PT, GENRES, getCatalog } from '../api/cinemeta'
import type { CatalogSort, TitleSummary, TitleType } from '../api/cinemeta'
import AnimeCard from '../components/AnimeCard'
import ErrorBox from '../components/ErrorBox'
import { useKeep, useKept } from '../lib/keepPages'

const SERIES_GENRES = [...GENRES, 'Reality-TV', 'Talk-Show', 'Game-Show']

const SORTS: { value: CatalogSort; label: string }[] = [
  { value: 'top', label: 'Populares agora' },
  { value: 'imdbRating', label: 'Mais bem avaliados' },
]

const COPY: Record<TitleType, { title: string; search: string; none: string }> = {
  movie: { title: 'Filmes', search: 'Nome do filme…', none: 'Nenhum filme encontrado.' },
  series: { title: 'Séries', search: 'Nome da série…', none: 'Nenhuma série encontrada.' },
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

interface State {
  items: TitleSummary[]
  /** a última página veio cheia: pode haver mais */
  more: boolean
  loading: boolean
  error?: Error
}

const EMPTY: State = { items: [], more: false, loading: true }

/** Catálogo de filmes ou de séries: populares, mais bem avaliados, por gênero ou pela busca. */
export default function Titles({ type }: { type: TitleType }) {
  const copy = COPY[type]
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const search = useDebounced(text, 400).trim()
  const genre = params.get('genero') ?? ''
  const sortParam = params.get('ordem') ?? ''
  const sort = SORTS.some((s) => s.value === sortParam) ? (sortParam as CatalogSort) : 'top'
  const key = JSON.stringify([sort, genre, search])
  const restored = useKept<State>(type, key)
  const [state, setState] = useState<State>(restored ?? EMPTY)
  useKeep(type, key, state.items.length > 0 ? { ...state, loading: false, error: undefined } : null)
  const requestId = useRef(0)

  const setParam = useCallback(
    (name: string, value: string) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) next.set(name, value)
          else next.delete(name)
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  useEffect(() => {
    if ((params.get('q') ?? '') !== search) setParam('q', search)
  }, [search, params, setParam])

  const load = useCallback(
    (skip: number) => {
      const id = ++requestId.current
      setState((s) => (skip === 0 ? { ...EMPTY } : { ...s, loading: true, error: undefined }))
      getCatalog(type, { sort, genre: genre || undefined, search: search || undefined, skip }).then(
        (items) => {
          if (id !== requestId.current) return
          setState((s) => {
            const base = skip === 0 ? [] : s.items
            const seen = new Set(base.map((m) => m.id))
            const fresh = items.filter((m) => !seen.has(m.id))
            // a busca vem numa página só; as listas vêm de 50 em 50
            return { items: [...base, ...fresh], more: !search && fresh.length > 0, loading: false }
          })
        },
        (error: Error) => {
          if (id !== requestId.current) return
          setState((s) => ({ ...s, loading: false, error }))
        },
      )
    },
    [type, sort, genre, search],
  )

  // voltando de um título, a lista já está na tela
  const ready = useRef(restored ? key : null)
  useEffect(() => {
    if (ready.current === key) return
    ready.current = null
    load(0)
  }, [key, load])

  const genres = type === 'series' ? SERIES_GENRES : [...GENRES]

  return (
    <div className="page">
      <h1 className="page-title">{copy.title}</h1>
      <div className="filters">
        <input
          type="search"
          placeholder={copy.search}
          aria-label={copy.search.replace('…', '')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select
          aria-label="Gênero"
          value={genre}
          disabled={!!search}
          onChange={(e) => setParam('genero', e.target.value)}
        >
          <option value="">Todos os gêneros</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {GENRE_PT[g] ?? g}
            </option>
          ))}
        </select>
        <select aria-label="Ordem" value={sort} disabled={!!search} onChange={(e) => setParam('ordem', e.target.value)}>
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {state.error && state.items.length === 0 ? (
        <ErrorBox error={state.error} onRetry={() => load(0)} />
      ) : state.items.length === 0 ? (
        <p className="hint">{state.loading ? 'Carregando…' : copy.none}</p>
      ) : (
        <>
          <div className="grid">
            {state.items.map((m) => (
              <AnimeCard
                key={m.id}
                to={`/titulo/${m.type}/${m.id}`}
                title={m.name}
                cover={m.poster ?? ''}
                subtitle={[m.year, m.rating && `★ ${m.rating}`].filter(Boolean).join(' · ') || undefined}
              />
            ))}
          </div>
          {state.error && <ErrorBox error={state.error} onRetry={() => load(state.items.length)} />}
          {state.more && !state.error && (
            <div className="load-more">
              <button className="btn" disabled={state.loading} onClick={() => load(state.items.length)}>
                {state.loading ? 'Carregando…' : 'Carregar mais'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

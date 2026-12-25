import { Loading, SkelCards } from '../components/Skeleton'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { browseAnime, FORMATS, GENRES, SORTS, STATUSES } from '../api/anilist'
import type { BrowseFilters, BrowsePage, SortKey } from '../api/anilist'
import { readStored, writeStored } from '../lib/stored'
import type { Media } from '../api/types'
import AnimeCard from '../components/AnimeCard'
import ErrorBox from '../components/ErrorBox'
import { useKeep, useKept } from '../lib/keepPages'
import { displayTitle } from '../lib/text'
import { useSearchText } from '../lib/useSearchText'

// o AniList não informa totais acima disso
const TOTAL_CAP = 5000

const FORMAT_LABEL = Object.fromEntries(FORMATS.map((f) => [f.value, f.label]))

function readYear(text: string | null): number | undefined {
  const n = Number(text)
  return Number.isInteger(n) && n >= 1940 && n <= 2100 ? n : undefined
}

interface State {
  media: Media[]
  page: number
  hasNextPage: boolean
  total: number | null
  loading: boolean
  error?: Error
}

const EMPTY: State = { media: [], page: 0, hasNextPage: false, total: null, loading: true }

export default function Catalog() {
  const [params, setParams] = useSearchParams()
  const { text, search, type } = useSearchText()

  const genre = params.get('genero') ?? ''
  const yearText = params.get('ano') ?? ''
  const format = params.get('formato') ?? ''
  const status = params.get('situacao') ?? ''
  const sortParam = params.get('ordem') ?? ''
  const sort = SORTS.some((s) => s.value === sortParam) ? (sortParam as SortKey) : undefined

  const filters: BrowseFilters = {
    search: search.trim() || undefined,
    genre: genre || undefined,
    year: readYear(yearText),
    format: format || undefined,
    status: status || undefined,
    sort,
  }
  const key = JSON.stringify(filters)

  const restored = useKept<State>('animes', key)
  const [state, setState] = useState<State>(restored ?? EMPTY)
  useKeep('animes', key, state.media.length > 0 ? { ...state, loading: false, error: undefined } : null)
  // cada pedido ganha um número; respostas de pedidos antigos são descartadas
  const requestId = useRef(0)

  const setParam = useCallback(
    (name: string, value: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) next.set(name, value)
          else next.delete(name)
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const load = useCallback(
    (page: number) => {
      const id = ++requestId.current
      const current: BrowseFilters = JSON.parse(key)
      // a primeira página de uma lista (sem busca) fica guardada no aparelho: ao abrir, ela já aparece
      // e é trocada pela nova quando chega
      const keep = page === 1 && !current.search?.trim() ? `animes:${key}` : null
      const stored = keep ? readStored<BrowsePage>(keep) : undefined
      setState((s) =>
        page !== 1
          ? { ...s, loading: true, error: undefined }
          : stored
            ? { media: stored.media, page: 1, hasNextPage: stored.hasNextPage, total: stored.total, loading: true }
            : { ...EMPTY },
      )
      browseAnime(current, page).then(
        (res) => {
          if (keep) writeStored(keep, res)
          if (id !== requestId.current) return
          setState((s) => {
            const base = page === 1 ? [] : s.media
            const seen = new Set(base.map((m) => m.id))
            return {
              media: [...base, ...res.media.filter((m) => !seen.has(m.id))],
              page,
              hasNextPage: res.hasNextPage,
              total: res.total,
              loading: false,
            }
          })
        },
        (error: Error) => {
          if (id !== requestId.current) return
          setState((s) => ({ ...s, loading: false, error }))
        },
      )
    },
    [key],
  )

  // voltando de um anime, a lista já está na tela
  const ready = useRef(restored ? key : null)
  useEffect(() => {
    if (ready.current === key) return
    ready.current = null
    load(1)
  }, [key, load])

  return (
    <div className="page">
      <h1 className="page-title">Animes</h1>
      <div className="filters">
        <input
          type="search"
          placeholder="Nome do anime…"
          aria-label="Nome do anime"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        <select aria-label="Gênero" value={genre} onChange={(e) => setParam('genero', e.target.value)}>
          <option value="">Todos os gêneros</option>
          {GENRES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select aria-label="Formato" value={format} onChange={(e) => setParam('formato', e.target.value)}>
          <option value="">Todos os formatos</option>
          {FORMATS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <select aria-label="Situação" value={status} onChange={(e) => setParam('situacao', e.target.value)}>
          <option value="">Qualquer situação</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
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
          onChange={(e) => setParam('ano', e.target.value)}
        />
        <select aria-label="Ordem" value={sort ?? ''} onChange={(e) => setParam('ordem', e.target.value)}>
          <option value="">{filters.search ? 'Mais relevantes' : 'Popularidade'}</option>
          {SORTS.filter((s) => filters.search || s.value !== 'POPULARITY_DESC').map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {state.total !== null && state.media.length > 0 && (
        <p className="catalog-total">
          {state.total >= TOTAL_CAP
            ? `Mais de ${TOTAL_CAP.toLocaleString('pt-BR')} animes`
            : `${state.total.toLocaleString('pt-BR')} ${state.total === 1 ? 'anime' : 'animes'}`}
        </p>
      )}

      {state.error && state.media.length === 0 ? (
        <ErrorBox error={state.error} onRetry={() => load(1)} />
      ) : state.media.length === 0 ? (
        state.loading ? (
          <Loading className="grid" text="Carregando…">
            <SkelCards count={12} />
          </Loading>
        ) : (
          <p className="hint">Nenhum anime encontrado.</p>
        )
      ) : (
        <>
          <div className="grid">
            {state.media.map((m) => (
              <AnimeCard
                key={m.id}
                id={m.id}
                title={displayTitle(m.title)}
                cover={m.coverImage.large}
                subtitle={[
                  m.seasonYear,
                  m.format ? (FORMAT_LABEL[m.format] ?? m.format) : null,
                  m.averageScore ? `★ ${m.averageScore}%` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
          </div>
          {state.error && <ErrorBox error={state.error} onRetry={() => load(state.page + 1)} />}
          {state.hasNextPage && !state.error && (
            <div className="load-more">
              <button className="btn" disabled={state.loading} onClick={() => load(state.page + 1)}>
                {state.loading ? 'Carregando…' : 'Carregar mais'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

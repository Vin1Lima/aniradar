import { useState } from 'react'
import AnimeCard from '../components/AnimeCard'
import { entryLink, progressLabel, STATUS_LABEL, STATUSES, type ListEntry, type Status } from '../lib/list'
import { useList } from '../lib/useList'

type Kind = 'all' | 'anime' | 'movie' | 'series'

const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'anime', label: 'Animes' },
  { value: 'movie', label: 'Filmes' },
  { value: 'series', label: 'Séries' },
]

const kindOf = (e: ListEntry): Exclude<Kind, 'all'> => e.kind ?? 'anime'

export default function MyList() {
  const { list, increment } = useList()
  const [tab, setTab] = useState<Status>('WATCHING')
  const [kind, setKind] = useState<Kind>('all')
  const entries = Object.values(list).filter((e) => kind === 'all' || kindOf(e) === kind)
  const shown = entries.filter((e) => e.status === tab).sort((a, b) => b.updatedAt - a.updatedAt)
  const canIncrement = tab === 'WATCHING' || tab === 'PAUSED' || tab === 'PLANNING'

  return (
    <div className="page">
      <h1 className="page-title">Minha lista</h1>
      <div className="kind-filter" role="group" aria-label="Tipo">
        {KINDS.map((k) => (
          <button key={k.value} className="kind" aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="tabs" role="tablist">
        {STATUSES.map((s) => (
          <button
            key={s}
            role="tab"
            className="tab"
            aria-selected={tab === s}
            onClick={() => setTab(s)}
          >
            {STATUS_LABEL[s]} ({entries.filter((e) => e.status === s).length})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="hint">Nada aqui ainda.</p>
      ) : (
        <div className="grid">
          {shown.map((e) => {
            const movie = e.kind === 'movie'
            return (
              <AnimeCard
                key={e.id}
                to={entryLink(e)}
                title={e.title}
                cover={e.cover}
                subtitle={progressLabel(e) + (e.score ? ` · ★ ${e.score}` : '')}
                action={
                  canIncrement &&
                  (tab !== 'PLANNING' || movie) && (
                    <button
                      className="btn btn-small btn-primary"
                      onClick={() => increment(e.id)}
                      aria-label={movie ? `Marcar ${e.title} como visto` : `Marcar próximo episódio de ${e.title}`}
                    >
                      {movie ? '✓ Visto' : '+1'}
                    </button>
                  )
                }
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

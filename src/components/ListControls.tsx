import { progressLabel, STATUS_LABEL, STATUSES, type ListEntry, type Status } from '../lib/list'
import { useList } from '../lib/useList'

/** O que a lista guarda de um item, com os dados mais novos da fonte (AniList ou Cinemeta). */
export type ListItem = Pick<ListEntry, 'id' | 'kind' | 'title' | 'cover' | 'totalEpisodes'>

const MOVIE_STATUS: Partial<Record<Status, string>> = { COMPLETED: 'Visto', WATCHING: 'Assistindo agora' }

/**
 * Adicionar à lista, status, episódios vistos e nota. Serve para animes, filmes e séries;
 * filme não tem contagem de episódios.
 */
export default function ListControls({ item, inline = false }: { item: ListItem; inline?: boolean }) {
  const { list, upsert, remove } = useList()
  const entry = list[String(item.id)]
  const movie = item.kind === 'movie'
  const className = `status-controls${inline ? ' status-controls-inline' : ''}`

  // título, capa e total de episódios sempre vêm da fonte, que pode ter mudado
  const save = (changes: Partial<ListEntry>) => {
    const base = entry ?? { status: 'PLANNING' as Status, progress: 0, score: null }
    upsert({
      ...item,
      status: base.status,
      progress: base.progress,
      score: base.score,
      totalEpisodes: item.totalEpisodes ?? entry?.totalEpisodes ?? null,
      ...changes,
    })
  }

  if (!entry) {
    return (
      <div className={className}>
        <button className="btn btn-primary" onClick={() => save({})}>
          + Adicionar à lista
        </button>
      </div>
    )
  }

  const total = item.totalEpisodes ?? entry.totalEpisodes
  const atEnd = total != null && entry.progress >= total

  const step = (delta: number) => {
    const progress = Math.max(0, entry.progress + delta)
    let status = entry.status
    if (delta > 0 && total != null && progress >= total) status = 'COMPLETED'
    else if (delta > 0 && status === 'PLANNING') status = 'WATCHING'
    save({ progress, status })
  }

  return (
    <div className={className}>
      <label>
        Status
        <select
          aria-label="Status"
          value={entry.status}
          onChange={(e) => {
            const status = e.target.value as Status
            save(status === 'COMPLETED' && total != null ? { status, progress: total } : { status })
          }}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {(movie && MOVIE_STATUS[s]) || STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>

      {!movie && (
        <div className="stepper">
          <button
            className="btn btn-small"
            aria-label="Episódio anterior"
            disabled={entry.progress <= 0}
            onClick={() => step(-1)}
          >
            −
          </button>
          <output>{progressLabel({ ...entry, totalEpisodes: total })}</output>
          <button
            className="btn btn-small btn-primary"
            aria-label="Próximo episódio"
            disabled={atEnd}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
      )}

      <label>
        Minha nota
        <select
          aria-label="Minha nota"
          value={entry.score ?? ''}
          onChange={(e) => save({ score: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">–</option>
          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>

      <button
        className="btn btn-small btn-danger"
        onClick={() => {
          if (window.confirm(`Remover "${item.title}" da sua lista?`)) remove(item.id)
        }}
      >
        Remover da lista
      </button>
    </div>
  )
}

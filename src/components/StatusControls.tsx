import type { Media } from '../api/types'
import { progressLabel, STATUS_LABEL, STATUSES, type ListEntry, type Status } from '../lib/list'
import { displayTitle } from '../lib/text'
import { useList } from '../lib/useList'

export default function StatusControls({ media }: { media: Media }) {
  const { list, upsert, remove } = useList()
  const entry = list[media.id]

  // usa sempre os dados mais novos do AniList para título, capa e total de episódios
  const save = (changes: Partial<ListEntry>) => {
    const base = entry ?? { id: media.id, status: 'PLANNING' as Status, progress: 0, score: null }
    upsert({
      id: media.id,
      status: base.status,
      progress: base.progress,
      score: base.score,
      title: displayTitle(media.title),
      cover: media.coverImage.large,
      totalEpisodes: media.episodes ?? entry?.totalEpisodes ?? null,
      ...changes,
    })
  }

  if (!entry) {
    return (
      <div className="status-controls">
        <button className="btn btn-primary" onClick={() => save({})}>
          + Adicionar à lista
        </button>
      </div>
    )
  }

  const total = media.episodes ?? entry.totalEpisodes
  const atEnd = total != null && entry.progress >= total

  const step = (delta: number) => {
    const progress = Math.max(0, entry.progress + delta)
    let status = entry.status
    if (delta > 0 && total != null && progress >= total) status = 'COMPLETED'
    else if (delta > 0 && status === 'PLANNING') status = 'WATCHING'
    save({ progress, status })
  }

  return (
    <div className="status-controls">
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
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>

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
          if (window.confirm(`Remover "${displayTitle(media.title)}" da sua lista?`)) remove(media.id)
        }}
      >
        Remover da lista
      </button>
    </div>
  )
}

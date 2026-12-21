import { useState } from 'react'
import AnimeCard from '../components/AnimeCard'
import { progressLabel, STATUS_LABEL, STATUSES, type Status } from '../lib/list'
import { useList } from '../lib/useList'

export default function MyList() {
  const { list, increment } = useList()
  const [tab, setTab] = useState<Status>('WATCHING')
  const entries = Object.values(list)
  const shown = entries.filter((e) => e.status === tab).sort((a, b) => b.updatedAt - a.updatedAt)
  const canIncrement = tab === 'WATCHING' || tab === 'PAUSED'

  return (
    <div className="page">
      <h1 className="page-title">Minha lista</h1>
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
          {shown.map((e) => (
            <AnimeCard
              key={e.id}
              id={e.id}
              title={e.title}
              cover={e.cover}
              subtitle={progressLabel(e) + (e.score ? ` · ★ ${e.score}` : '')}
              action={
                canIncrement && (
                  <button
                    className="btn btn-small btn-primary"
                    onClick={() => increment(e.id)}
                    aria-label={`Marcar próximo episódio de ${e.title}`}
                  >
                    +1
                  </button>
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}

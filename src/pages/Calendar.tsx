import { Link } from 'react-router-dom'
import { getAiringSchedule } from '../api/anilist'
import ErrorBox from '../components/ErrorBox'
import { isAnime } from '../lib/list'
import { groupByDay } from '../lib/schedule'
import { displayTitle } from '../lib/text'
import { useAsync } from '../lib/useAsync'
import { useList } from '../lib/useList'

function startOfToday() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export default function Calendar() {
  const { list } = useList()
  // só animes: os horários de episódio vêm do AniList
  const ids = Object.values(list)
    .filter(isAnime)
    .filter((e) => e.status === 'WATCHING' || e.status === 'PLANNING')
    .map((e) => e.id)
    .sort((a, b) => a - b)
  const idsKey = ids.join(',')
  const start = startOfToday()
  const from = Math.floor(start.getTime() / 1000) - 1
  const to = from + 7 * 24 * 3600 + 1
  const q = useAsync(() => getAiringSchedule(ids, from, to), [idsKey, from])

  return (
    <div className="page">
      <h1 className="page-title">Calendário da semana</h1>
      {ids.length === 0 ? (
        <p className="hint">
          Adicione animes como "Assistindo" ou "Planejo assistir" para ver os próximos episódios aqui.
        </p>
      ) : q.error ? (
        <ErrorBox error={q.error} onRetry={q.retry} />
      ) : !q.data ? (
        <p className="hint">Carregando…</p>
      ) : (
        <div className="calendar">
          {groupByDay(q.data, start).map((day, i) => (
            <div key={day.label} className={`day${i === 0 ? ' today' : ''}`}>
              <h3>{day.label}</h3>
              {day.items.length === 0 ? (
                <p className="day-empty">Nenhum episódio</p>
              ) : (
                day.items.map((a) => (
                  <Link key={`${a.media.id}-${a.episode}`} to={`/anime/${a.media.id}`} className="airing">
                    <img src={a.media.coverImage.large} alt="" loading="lazy" decoding="async" />
                    <div>
                      <div className="airing-title">{displayTitle(a.media.title)}</div>
                      <div className="airing-meta">
                        {new Date(a.airingAt * 1000).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · Ep {a.episode}
                      </div>
                    </div>
                  </Link>
                ))
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

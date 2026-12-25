import { SkelRow } from '../components/Skeleton'
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { getAiringSchedule, getSeasonAnime } from '../api/anilist'
import { getCatalog } from '../api/cinemeta'
import type { TitleSummary, TitleType } from '../api/cinemeta'
import AnimeCard from '../components/AnimeCard'
import Countdown from '../components/Countdown'
import ErrorBox from '../components/ErrorBox'
import Row from '../components/Row'
import TrailerModal from '../components/TrailerModal'
import { isTv } from '../lib/desktop'
import { isAnime } from '../lib/list'
import { resumeLeft } from '../lib/resume'
import { currentSeason, seasonLabel } from '../lib/season'
import { cleanDescription, displayTitle } from '../lib/text'
import { useAsync } from '../lib/useAsync'
import { useList } from '../lib/useList'
import { useWatched } from '../lib/useWatched'
import { continueItems, hideWatched } from '../lib/watched'
import { getVideoSources } from '../lib/video'

const WEEK = 7 * 24 * 3600
const AIRING_STEP_MS = 5 * 60 * 1000

/** Uma fileira de filmes ou séries populares; se o catálogo não responder, some sem atrapalhar. */
function TitleRow({ type, label, more }: { type: TitleType; label: string; more: string }) {
  const q = useAsync(() => getCatalog(type), [type], `inicio:${type}`)
  if (q.error) return null
  if (!q.data) return <SkelRow title={label} text={`Carregando ${label.toLowerCase()}…`} />
  return (
    <Row title={label} more={more}>
      {q.data.slice(0, 20).map((m: TitleSummary) => (
        <AnimeCard
          key={m.id}
          to={`/titulo/${m.type}/${m.id}`}
          title={m.name}
          cover={m.poster ?? ''}
          subtitle={[m.year, m.rating && `★ ${m.rating}`].filter(Boolean).join(' · ') || undefined}
        />
      ))}
    </Row>
  )
}

export default function Home() {
  const { list, increment } = useList()
  const { season, year } = currentSeason(new Date())
  const seasonQ = useAsync(() => getSeasonAnime(season, year), [season, year], `temporada:${season}:${year}`)

  const entries = Object.values(list)
  const watched = useWatched()
  // o último episódio de cada anime e série assistido, depois o que está "Assistindo" na lista
  const watching = continueItems(watched, list, (key) => resumeLeft(key))
  const trackedIds = entries
    .filter(isAnime)
    .filter((e) => e.status === 'WATCHING' || e.status === 'PLANNING')
    .map((e) => e.id)
  const idsKey = trackedIds.sort((a, b) => a - b).join(',')
  const airingQ = useAsync(() => {
    // de 5 em 5 minutos: voltar para cá logo em seguida usa a resposta que já veio
    const now = Math.floor(Date.now() / AIRING_STEP_MS) * (AIRING_STEP_MS / 1000)
    return getAiringSchedule(trackedIds, now, now + WEEK)
  }, [idsKey])

  const hero = seasonQ.data?.find((m) => m.bannerImage) ?? seasonQ.data?.[0]
  const heroTrailer = hero && !isTv() ? getVideoSources(hero).find((s) => s.kind === 'trailer') : undefined
  const [showTrailer, setShowTrailer] = useState(false)
  const closeTrailer = useCallback(() => setShowTrailer(false), [])

  return (
    <div className="page home">
      {hero && (
        <section
          className="hero"
          style={{ backgroundImage: `url(${hero.bannerImage ?? hero.coverImage.extraLarge})` }}
        >
          <div className="hero-shade">
            <span className="tag">Anime da temporada</span>
            <h1>{displayTitle(hero.title)}</h1>
            <p className="hero-desc">{cleanDescription(hero.description)}</p>
            <div className="hero-actions">
              {heroTrailer && (
                <button className="btn btn-primary" onClick={() => setShowTrailer(true)}>
                  ▶ Trailer
                </button>
              )}
              <Link to={`/anime/${hero.id}`} className={heroTrailer ? 'btn' : 'btn btn-primary'}>
                Ver detalhes
              </Link>
            </div>
          </div>
        </section>
      )}

      {showTrailer && heroTrailer && <TrailerModal source={heroTrailer} onClose={closeTrailer} />}

      {watching.length > 0 && (
        <Row title="Continuar assistindo">
          {watching.map((item) => {
            const entry = item.listId !== undefined ? list[String(item.listId)] : undefined
            return (
              <AnimeCard
                key={item.key}
                to={item.to}
                title={item.title}
                cover={item.cover}
                subtitle={item.subtitle}
                action={
                  (entry || item.removable) && (
                    <span className="card-actions">
                      {entry && (
                        <button
                          className="btn btn-small btn-primary"
                          onClick={() => increment(entry.id)}
                          aria-label={
                            entry.kind === 'movie' ? `Marcar ${entry.title} como visto` : `Marcar próximo episódio de ${entry.title}`
                          }
                        >
                          {entry.kind === 'movie' ? '✓ Visto' : '+1'}
                        </button>
                      )}
                      {item.removable && (
                        <button
                          className="btn btn-small btn-ghost"
                          onClick={() => hideWatched(item.key)}
                          aria-label={`Tirar ${item.title} de Continuar assistindo`}
                          title="Tirar da linha"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  )
                }
              />
            )
          })}
        </Row>
      )}

      {trackedIds.length === 0 ? (
        <p className="hint">
          Adicione animes à sua lista para ver aqui quando sai o próximo episódio.
        </p>
      ) : airingQ.error ? (
        <ErrorBox error={airingQ.error} onRetry={airingQ.retry} />
      ) : (
        airingQ.data &&
        airingQ.data.length > 0 && (
          <Row title="Sai esta semana">
            {airingQ.data.map((a) => (
              <AnimeCard
                key={`${a.media.id}-${a.episode}`}
                id={a.media.id}
                title={displayTitle(a.media.title)}
                cover={a.media.coverImage.large}
                subtitle={
                  <>
                    Ep {a.episode} · <Countdown airingAt={a.airingAt} />
                  </>
                }
              />
            ))}
          </Row>
        )
      )}

      {seasonQ.error ? (
        <ErrorBox error={seasonQ.error} onRetry={seasonQ.retry} />
      ) : seasonQ.loading && !seasonQ.data ? (
        <SkelRow title={`Animes da temporada · ${seasonLabel(season, year)}`} text="Carregando temporada…" />
      ) : (
        <Row title={`Animes da temporada · ${seasonLabel(season, year)}`} more="/catalogo">
          {seasonQ.data?.map((m) => (
            <AnimeCard
              key={m.id}
              id={m.id}
              title={displayTitle(m.title)}
              cover={m.coverImage.large}
              subtitle={m.averageScore ? `★ ${m.averageScore}%` : undefined}
            />
          ))}
        </Row>
      )}

      <TitleRow type="movie" label="Filmes em alta" more="/filmes" />
      <TitleRow type="series" label="Séries em alta" more="/series" />
    </div>
  )
}

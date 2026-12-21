import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { getAiringSchedule, getSeasonAnime } from '../api/anilist'
import AnimeCard from '../components/AnimeCard'
import Countdown from '../components/Countdown'
import ErrorBox from '../components/ErrorBox'
import Row from '../components/Row'
import TrailerModal from '../components/TrailerModal'
import { progressLabel } from '../lib/list'
import { currentSeason, seasonLabel } from '../lib/season'
import { cleanDescription, displayTitle } from '../lib/text'
import { useAsync } from '../lib/useAsync'
import { useList } from '../lib/useList'
import { getVideoSources } from '../lib/video'

const WEEK = 7 * 24 * 3600

export default function Home() {
  const { list, increment } = useList()
  const { season, year } = currentSeason(new Date())
  const seasonQ = useAsync(() => getSeasonAnime(season, year), [season, year])

  const entries = Object.values(list)
  const watching = entries
    .filter((e) => e.status === 'WATCHING')
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const trackedIds = entries
    .filter((e) => e.status === 'WATCHING' || e.status === 'PLANNING')
    .map((e) => e.id)
  const idsKey = trackedIds.sort((a, b) => a - b).join(',')
  const airingQ = useAsync(() => {
    const now = Math.floor(Date.now() / 1000)
    return getAiringSchedule(trackedIds, now, now + WEEK)
  }, [idsKey])

  const hero = seasonQ.data?.find((m) => m.bannerImage) ?? seasonQ.data?.[0]
  const heroTrailer = hero ? getVideoSources(hero).find((s) => s.kind === 'trailer') : undefined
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
            <span className="tag">Destaque da temporada</span>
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
          {watching.map((e) => (
            <AnimeCard
              key={e.id}
              id={e.id}
              title={e.title}
              cover={e.cover}
              subtitle={progressLabel(e)}
              action={
                <button
                  className="btn btn-small btn-primary"
                  onClick={() => increment(e.id)}
                  aria-label={`Marcar próximo episódio de ${e.title}`}
                >
                  +1
                </button>
              }
            />
          ))}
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
        <p className="hint">Carregando temporada…</p>
      ) : (
        <Row title={`Temporada atual · ${seasonLabel(season, year)}`}>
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
    </div>
  )
}

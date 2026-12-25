import { Loading, SkelDetail } from '../components/Skeleton'
import { useParams, useSearchParams } from 'react-router-dom'
import { getAnime } from '../api/anilist'
import type { Media } from '../api/types'
import Countdown from '../components/Countdown'
import EpisodeList from '../components/EpisodeList'
import ErrorBox from '../components/ErrorBox'
import MalScore from '../components/MalScore'
import NotFound from '../components/NotFound'
import StatusControls from '../components/StatusControls'
import VideoPlayer from '../components/VideoPlayer'
import { isTv } from '../lib/desktop'
import { seasonLabel } from '../lib/season'
import { cleanDescription, displayTitle } from '../lib/text'
import { useAsync } from '../lib/useAsync'
import { getVideoSources } from '../lib/video'

const STATUS_PT: Record<string, string> = {
  RELEASING: 'Em exibição',
  FINISHED: 'Finalizado',
  NOT_YET_RELEASED: 'Ainda não lançado',
  CANCELLED: 'Cancelado',
  HIATUS: 'Em hiato',
}

export default function AnimeDetail() {
  const id = Number(useParams().id)
  const q = useAsync(() => getAnime(id), [id])

  if (!Number.isInteger(id) || id <= 0) {
    return <div className="page"><NotFound message="Anime não encontrado." /></div>
  }
  if (q.error) return <div className="page"><ErrorBox error={q.error} onRetry={q.retry} /></div>
  if (!q.data) {
    return (
      <div className="page">
        <Loading text="Carregando…">
          <SkelDetail />
        </Loading>
      </div>
    )
  }
  return <Detail media={q.data} />
}

function Detail({ media }: { media: Media }) {
  const [params] = useSearchParams()
  const title = displayTitle(media.title)
  const streaming = media.externalLinks.filter((l) => l.type === 'STREAMING')
  const videos = getVideoSources(media)
  const studio = media.studios.nodes[0]?.name
  const bannerStyle = media.bannerImage
    ? { backgroundImage: `url(${media.bannerImage})` }
    : { background: media.coverImage.color ?? '#26262e' }

  return (
    <div>
      <div className="detail-banner" style={bannerStyle} />
      <div className="page">
        <div className="detail">
          <div className="detail-side">
            <img className="detail-cover" src={media.coverImage.extraLarge} alt={`Capa de ${title}`} />
            <StatusControls media={media} />
          </div>

          <div className="detail-info">
            <h1>{title}</h1>
            {media.title.native && <p className="native">{media.title.native}</p>}

            <div className="facts">
              {media.averageScore != null && (
                <span>
                  Nota <strong>{media.averageScore}%</strong>
                </span>
              )}
              {media.format && <span>{media.format.replace('_', ' ')}</span>}
              <span>{media.episodes ?? '?'} episódios</span>
              {studio && <span>{studio}</span>}
              {media.season && media.seasonYear && <span>{seasonLabel(media.season, media.seasonYear)}</span>}
              <span>{STATUS_PT[media.status] ?? media.status}</span>
            </div>

            {media.idMal != null && <MalScore idMal={media.idMal} />}

            {media.nextAiringEpisode && (
              <div className="next-ep">
                Próximo: Ep {media.nextAiringEpisode.episode} em{' '}
                <Countdown airingAt={media.nextAiringEpisode.airingAt} />
              </div>
            )}

            {media.genres.length > 0 && (
              <div className="chips">
                {media.genres.map((g) => (
                  <span key={g} className="chip">
                    {g}
                  </span>
                ))}
              </div>
            )}

            {/* a TV não abre os sites oficiais nem os vídeos do YouTube dentro do app */}
            {videos.length > 0 && !isTv() && (
              <>
                <h2 className="section-title">Assistir</h2>
                <VideoPlayer sources={videos} />
              </>
            )}

            {!isTv() && <h2 className="section-title">Onde assistir</h2>}
            {isTv() ? null : streaming.length === 0 ? (
              <p className="hint">Nenhum link oficial conhecido.</p>
            ) : (
              <div className="watch-links">
                {streaming.map((l) => (
                  <a
                    key={l.url}
                    className="watch-link"
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ borderLeftColor: l.color ?? 'var(--accent)' }}
                  >
                    {l.icon && <img src={l.icon} alt="" />}
                    {l.site}
                    {l.language && <span className="card-sub">({l.language})</span>}
                  </a>
                ))}
              </div>
            )}

            <h2 className="section-title">Sinopse</h2>
            <p className="synopsis">{cleanDescription(media.description)}</p>

            <h2 className="section-title">Episódios</h2>
            <EpisodeList media={media} startAt={params.get('ep')} />
          </div>
        </div>
      </div>
    </div>
  )
}

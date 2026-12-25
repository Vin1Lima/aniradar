import { Loading, SkelDetail } from '../components/Skeleton'
import { useCallback, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { GENRE_PT, getTitle, seasonsOf } from '../api/cinemeta'
import type { TitleDetail, TitleEpisode, TitleType } from '../api/cinemeta'
import ErrorBox from '../components/ErrorBox'
import LazyImg from '../components/LazyImg'
import ListControls from '../components/ListControls'
import NotFound from '../components/NotFound'
import PlayerPanel from '../components/PlayerPanel'
import SeenMark from '../components/SeenMark'
import TrailerModal from '../components/TrailerModal'
import VersionList from '../components/VersionList'
import { addAddon, addonServes, fetchManifest, loadAddons, TORRENTIO_MANIFEST } from '../lib/addons'
import type { Addon } from '../lib/addons'
import { isTv } from '../lib/desktop'
import { isFinished } from '../lib/resume'
import { episodeSeen } from '../lib/seen'
import { gatherTitleVersions } from '../lib/sources'
import { useAsync } from '../lib/useAsync'
import { useAutoPlay } from '../lib/useAutoPlay'
import type { NextOf, PlayTarget } from '../lib/useAutoPlay'
import { useList } from '../lib/useList'
import { useWatched } from '../lib/useWatched'
import { youtubeEmbed } from '../lib/video'
import type { VideoSource } from '../lib/video'

const isType = (t: string | undefined): t is TitleType => t === 'movie' || t === 'series'

export default function TitlePage() {
  const { type, id } = useParams()
  const ok = isType(type) && !!id && /^tt\d+$/.test(id)
  const q = useAsync(() => (ok ? getTitle(type, id) : Promise.reject(new Error('Título não encontrado.'))), [type, id])

  if (!ok) {
    return (
      <div className="page">
        <NotFound message="Título não encontrado." />
      </div>
    )
  }
  if (q.error) {
    return (
      <div className="page">
        <ErrorBox error={q.error} onRetry={q.retry} />
      </div>
    )
  }
  if (!q.data) {
    return (
      <div className="page">
        <Loading text="Carregando…">
          <SkelDetail />
        </Loading>
      </div>
    )
  }
  return <Title key={q.data.id} title={q.data} />
}

function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

const released = (e: TitleEpisode, now: number) => !e.released || new Date(e.released).getTime() <= now

/**
 * Sem add-on que com certeza busque pelo IMDb, oferece o Torrentio com as fontes padrão num clique.
 * Add-ons salvos antes não dizem o que buscam: o Torrentio só com fontes de anime acha pouca coisa.
 */
function AddonHint({ addons, onAdded }: { addons: Addon[]; onAdded: (list: Addon[]) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (addons.some((a) => a.idPrefixes?.includes('tt') || a.manifestUrl === TORRENTIO_MANIFEST)) return null
  async function add() {
    setBusy(true)
    setError(null)
    try {
      onAdded(addAddon(localStorage, await fetchManifest(TORRENTIO_MANIFEST)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui adicionar o Torrentio.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="addon-hint">
      <p>
        {addons.length === 0
          ? 'Para assistir, o ViStream precisa de um add-on que ache filmes e séries. O Torrentio com as fontes padrão faz isso.'
          : 'Seus add-ons podem achar pouca coisa de filmes e séries. O Torrentio com as fontes padrão acha bem mais.'}
      </p>
      <button className="btn btn-primary" disabled={busy} onClick={() => void add()}>
        {busy ? 'Adicionando…' : 'Adicionar o Torrentio'}
      </button>
      {error && <p className="hint">{error}</p>}
    </div>
  )
}

function Title({ title }: { title: TitleDetail }) {
  const [addons, setAddons] = useState(() => loadAddons(localStorage))
  const isMovie = title.type === 'movie'
  // especiais ficam de fora da contagem da lista
  const listTotal = title.episodes.filter((e) => e.season > 0).length
  // filme não entra em "Continuar assistindo"
  const play = useAutoPlay(isMovie ? undefined : { id: title.id, kind: 'series', title: title.name, cover: title.poster ?? '', total: listTotal || undefined })
  const [showTrailer, setShowTrailer] = useState(false)
  const closeTrailer = useCallback(() => setShowTrailer(false), [])
  const [logoFailed, setLogoFailed] = useState(false)
  const canWatch = addons.length > 0

  const trailer: VideoSource | null = useMemo(() => {
    const yt = title.trailer ? youtubeEmbed(`https://www.youtube.com/watch?v=${title.trailer}`) : null
    return yt ? { key: 'trailer', label: `Trailer de ${title.name}`, kind: 'trailer', ...yt } : null
  }, [title])

  const seasons = useMemo(() => seasonsOf(title.episodes), [title.episodes])
  // o episódio em que a pessoa está: o último que tocou ou, sem registro aqui, o do link
  const [params] = useSearchParams()
  const watched = useWatched()[title.id]
  const inList = useList().list[title.id]
  const here = title.episodes.find((e) => `${e.season}:${e.episode}` === (watched?.episode ?? params.get('ep')))
  const [season, setSeason] = useState(() => here?.season ?? seasons.find((s) => s > 0) ?? seasons[0] ?? 1)
  const episodes = title.episodes.filter((e) => e.season === season)
  const now = Date.now()

  // a série em ordem, por todas as temporadas; especiais ficam de fora (também da contagem da lista)
  const inOrder = useMemo(
    () => title.episodes.filter((e) => e.season > 0).sort((a, b) => a.season - b.season || a.episode - b.episode),
    [title.episodes],
  )
  const movieTarget: PlayTarget = { key: 'movie', title: title.name, label: 'o filme', film: title.id, skip: { imdbId: title.id } }
  const episodeTarget = (e: TitleEpisode): PlayTarget => ({
    key: `${e.season}:${e.episode}`,
    title: `${title.name} — T${e.season}E${e.episode}`,
    label: `o episódio ${e.episode} da temporada ${e.season}`,
    ordinal: inOrder.indexOf(e) + 1 || undefined,
    skip: { imdbId: title.id, season: e.season, episode: e.episode },
  })
  const gather = (e?: TitleEpisode) => () =>
    gatherTitleVersions({
      imdbId: title.id,
      name: title.name,
      year: title.year,
      season: e?.season,
      episode: e?.episode,
      addons,
    })

  // o próximo episódio (temporada seguinte também), se já saiu
  const nextOf: NextOf = (t) => {
    const i = inOrder.findIndex((e) => `${e.season}:${e.episode}` === t.key)
    const e = i >= 0 ? inOrder[i + 1] : undefined
    return e && released(e, Date.now()) ? { target: episodeTarget(e), gather: gather(e) } : null
  }

  // botão de continuar: o mesmo episódio ou, se ele terminou, o seguinte
  const hereTarget = here && episodeTarget(here)
  const finished = !!watched && isFinished(watched.resumeKey)
  const upNext = !hereTarget ? null : finished ? nextOf(hereTarget) : { target: hereTarget, gather: gather(here) }

  const versionList = (target: PlayTarget, e?: TitleEpisode) => (
    <VersionList
      label={isMovie ? 'Versões do filme' : `Versões do episódio ${e!.episode}`}
      loadKey={`${target.key}|${addons.length}`}
      gather={gather(e)}
      sources={addons.filter((a) => addonServes(a, 'tt')).map((a) => a.name)}
      canPlay={play.helperUp}
      desktop={play.isDesktop}
      busy={play.starting}
      currentKey={play.playingKey(target.key)}
      onWatch={(v) => play.choose(target, v, nextOf)}
    />
  )

  const facts = [
    title.year,
    title.runtime,
    ...title.genres.slice(0, 3).map((g) => GENRE_PT[g] ?? g),
  ].filter(Boolean)

  return (
    <div className="title-page">
      <section
        className="title-hero"
        style={title.background ? { backgroundImage: `url(${title.background})` } : undefined}
      >
        <div className="title-hero-shade">
          {title.logo && !logoFailed ? (
            <h1 className="title-logo">
              <img src={title.logo} alt={title.name} onError={() => setLogoFailed(true)} />
            </h1>
          ) : (
            <h1 className="title-name">{title.name}</h1>
          )}
          <p className="title-facts">
            {title.rating && (
              <span className="title-rating" title="Nota no IMDb">
                ★ {title.rating}
              </span>
            )}
            {facts.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </p>
          {title.description && <p className="title-desc">{title.description}</p>}
          <div className="hero-actions">
            {upNext && canWatch && !play.active && (
              <button
                className="btn btn-primary btn-big"
                disabled={play.searching !== null || play.starting}
                onClick={() => void play.autoPlay(upNext.target, upNext.gather, nextOf)}
              >
                {play.searching === upNext.target.key
                  ? 'Procurando…'
                  : `▶ ${finished ? 'Assistir' : 'Continuar'} T${upNext.target.key.replace(':', 'E')}`}
              </button>
            )}
            {isMovie && canWatch && (
              <>
                <button
                  className="btn btn-primary btn-big"
                  disabled={play.searching !== null || play.starting}
                  aria-label={`Assistir ${title.name}`}
                  title="Escolhe sozinho a melhor versão e começa a tocar"
                  onClick={() => void play.autoPlay(movieTarget, gather())}
                >
                  {play.searching === 'movie' ? 'Procurando…' : '▶ Assistir'}
                </button>
                <button className="btn" aria-expanded={play.open === 'movie'} onClick={() => play.toggle('movie')}>
                  {play.open === 'movie' ? 'Fechar versões' : 'Versões'}
                </button>
              </>
            )}
            {trailer && !isTv() && (
              <button className="btn" onClick={() => setShowTrailer(true)}>
                Trailer
              </button>
            )}
            {!isTv() && <a className="btn btn-ghost" href={`https://www.imdb.com/title/${title.id}/`} target="_blank" rel="noopener noreferrer">
              IMDb ↗
            </a>}
          </div>
        </div>
      </section>

      {showTrailer && trailer && <TrailerModal source={trailer} onClose={closeTrailer} />}

      <div className="page title-list">
        <ListControls
          inline
          item={{
            id: title.id,
            kind: title.type,
            title: title.name,
            cover: title.poster ?? '',
            // filme conta como um "episódio"; série, os episódios das temporadas (sem especiais)
            totalEpisodes: isMovie ? 1 : listTotal || null,
          }}
        />
      </div>

      <div className="page">
        <AddonHint addons={addons} onAdded={setAddons} />
        <PlayerPanel play={play} />
        {isMovie && play.open === 'movie' && versionList(movieTarget)}

        {!isMovie && (
          <section className="seasons" aria-label="Temporadas">
            {seasons.length === 0 ? (
              <p className="hint">Ainda não há lista de episódios para esta série.</p>
            ) : (
              <>
                <div className="season-tabs" role="tablist" aria-label="Temporada">
                  {seasons.map((s) => (
                    <button
                      key={s}
                      role="tab"
                      aria-selected={s === season}
                      className="season-tab"
                      onClick={() => setSeason(s)}
                    >
                      {s === 0 ? 'Especiais' : `Temporada ${s}`}
                    </button>
                  ))}
                </div>
                <ol className="episode-list">
                  {episodes.map((e) => {
                    const target = episodeTarget(e)
                    const isOpen = play.open === target.key
                    const out = released(e, now)
                    return (
                      <li
                        key={e.id}
                        className={`episode${isOpen ? ' episode-open' : ''}${e === here ? ' episode-here' : ''}`}
                        aria-current={e === here ? 'true' : undefined}
                      >
                        <span className="episode-number">{e.episode}</span>
                        {e.thumbnail && <LazyImg className="episode-thumb" src={e.thumbnail} />}
                        <div className="episode-text">
                          <span className="episode-title">{e.name}</span>
                          {e.overview && <span className="episode-overview">{e.overview}</span>}
                        </div>
                        <div className="episode-meta">
                          {e.released && <span>{out ? formatDate(e.released) : `Estreia ${formatDate(e.released)}`}</span>}
                          <SeenMark seen={episodeSeen(inList, target.ordinal, isFinished(target.title))} resumeKey={target.title} />
                          {canWatch && out && (
                            <>
                              <button
                                className="btn btn-small btn-primary"
                                disabled={play.searching !== null || play.starting}
                                aria-label={`Assistir T${e.season}E${e.episode}`}
                                title="Escolhe sozinho a melhor versão e começa a tocar"
                                onClick={() => void play.autoPlay(target, gather(e), nextOf)}
                              >
                                {play.searching === target.key ? 'Procurando…' : '▶ Assistir'}
                              </button>
                              <button
                                className="btn btn-small"
                                aria-expanded={isOpen}
                                aria-label={`Ver versões de T${e.season}E${e.episode}`}
                                onClick={() => play.toggle(target.key)}
                              >
                                {isOpen ? 'Fechar' : 'Versões'}
                              </button>
                            </>
                          )}
                        </div>
                        {isOpen && versionList(target, e)}
                      </li>
                    )
                  })}
                </ol>
              </>
            )}
          </section>
        )}

        {(title.cast.length > 0 || title.director.length > 0) && (
          <dl className="credits">
            {title.director.length > 0 && (
              <>
                <dt>Direção</dt>
                <dd>{title.director.join(', ')}</dd>
              </>
            )}
            {title.cast.length > 0 && (
              <>
                <dt>Elenco</dt>
                <dd>{title.cast.join(', ')}</dd>
              </>
            )}
          </dl>
        )}
      </div>
    </div>
  )
}

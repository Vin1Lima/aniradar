import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAniListEpisodeInfo } from '../api/anilist'
import type { AniListEpisodeInfo } from '../api/anilist'
import { getMalEpisodes } from '../api/jikan'
import { getKitsuEpisodes } from '../api/kitsu'
import type { Media } from '../api/types'
import { buildAniListEpisodes, parseStreamingEpisodes } from '../lib/episodes'
import type { Episode, EpisodePage, OfficialEpisode } from '../lib/episodes'
import { parseFeed } from '../lib/feed'
import type { FeedItem } from '../lib/feed'
import { getDefaultFeed } from '../lib/feeds'
import { helperOnline, loadFeedXml } from '../lib/helper'
import { bestRelease, feedUrlFor, findEpisode } from '../lib/match'
import { useTorrent } from '../lib/useTorrent'
import Countdown from './Countdown'
import TorrentPlayer from './TorrentPlayer'

type Source = 'mal' | 'kitsu' | 'anilist'

const SOURCE_LABEL: Record<Source, string> = {
  mal: 'MyAnimeList',
  kitsu: 'Kitsu',
  anilist: 'AniList',
}

interface Props {
  media: Pick<Media, 'id' | 'idMal' | 'episodes' | 'nextAiringEpisode'> &
    Partial<Pick<Media, 'title' | 'synonyms'>>
}

type FeedState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'ready'; title: string; items: FeedItem[]; online: boolean }
  | { status: 'error'; message: string }

/** Lê o feed padrão (o ★ da página Torrents) para achar os episódios deste anime. */
function useDefaultFeed(query: string) {
  const [state, setState] = useState<FeedState>({ status: 'off' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const template = getDefaultFeed(localStorage)
    if (!template) {
      setState({ status: 'off' })
      return
    }
    let alive = true
    setState({ status: 'loading' })
    ;(async () => {
      try {
        const online = await helperOnline()
        const feed = parseFeed(await loadFeedXml(feedUrlFor(template, query)))
        if (alive) setState({ status: 'ready', title: feed.title, items: feed.items, online })
      } catch (err) {
        if (!alive) return
        const message = err instanceof Error && err.message ? err.message : 'Não consegui ler o feed.'
        setState({ status: 'error', message })
      }
    })()
    return () => {
      alive = false
    }
  }, [query, attempt])

  return { state, retry: () => setAttempt((n) => n + 1) }
}

const EMPTY_INFO: AniListEpisodeInfo = { official: [], aired: [] }

function formatDate(text: string): string {
  const d = new Date(text.length === 10 ? `${text}T00:00:00Z` : text)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

function Summary({ media }: Props) {
  const next = media.nextAiringEpisode
  return (
    <p className="hint episode-summary">
      {media.episodes != null ? `${media.episodes} episódios` : 'Número de episódios ainda não informado'}
      {next && (
        <>
          {' · '}Próximo: Ep {next.episode} em <Countdown airingAt={next.airingAt} />
        </>
      )}
    </p>
  )
}

const ok = (p: EpisodePage | null) => !!p && p.episodes.length > 0

function FeedStatus({ state, found, onRetry }: { state: FeedState; found: number; onRetry: () => void }) {
  if (state.status === 'off') {
    return (
      <p className="hint episode-feed">
        Para assistir por torrent, abra um feed na página <a href="#/torrents">Torrents</a> e marque “★ Abrir
        sempre este feed”.
      </p>
    )
  }
  if (state.status === 'loading') return <p className="hint episode-feed">Procurando os episódios no seu feed…</p>
  if (state.status === 'error') {
    return (
      <div className="error-box episode-feed" role="alert">
        <p>Não consegui ler o seu feed: {state.message}</p>
        <button className="btn btn-small" onClick={onRetry}>
          Tentar de novo
        </button>
      </div>
    )
  }
  return (
    <p className="hint episode-feed">
      Feed {state.title}:{' '}
      {found === 0
        ? 'nenhum episódio deste anime encontrado.'
        : `${found} ${found === 1 ? 'episódio encontrado' : 'episódios encontrados'}.`}
      {!state.online && ' Ligue o ajudante (npm run torrent) para assistir aqui.'}
    </p>
  )
}

export default function EpisodeList({ media }: Props) {
  const { id, idMal } = media
  const [list, setList] = useState<Episode[]>([])
  const [page, setPage] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [source, setSource] = useState<Source | null>(null)
  const [official, setOfficial] = useState<Map<number, OfficialEpisode>>(new Map())
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const info = useRef<AniListEpisodeInfo>(EMPTY_INFO)
  const run = useRef(0)

  const names = useMemo(
    () =>
      [media.title?.romaji, media.title?.english, ...(media.synonyms ?? [])].filter(
        (n): n is string => !!n,
      ),
    [media.title?.romaji, media.title?.english, media.synonyms],
  )
  const feed = useDefaultFeed(names[0] ?? '')
  const releases = useMemo(() => {
    const found = new Map<number, FeedItem>()
    if (feed.state.status !== 'ready') return found
    for (const e of list) {
      const best = bestRelease(findEpisode(feed.state.items, names, e.number))
      if (best) found.set(e.number, best)
    }
    return found
  }, [feed.state, list, names])

  const torrent = useTorrent()
  const [starting, setStarting] = useState<number | null>(null)
  const [watchError, setWatchError] = useState<string | null>(null)
  const playerRef = useRef<HTMLDivElement>(null)

  async function watch(n: number, item: FeedItem) {
    setStarting(n)
    setWatchError(null)
    try {
      const link = item.magnet ?? item.torrentUrl!
      await torrent.watch(item.magnet ? { magnet: item.magnet } : { url: item.torrentUrl! }, {
        title: item.title,
        link,
        tag: String(n),
      })
      playerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    } catch (err) {
      setWatchError(err instanceof Error && err.message ? err.message : 'Não consegui abrir o torrent.')
    } finally {
      setStarting(null)
    }
  }

  const fromAniList = useCallback(
    (n: number) =>
      buildAniListEpisodes(
        {
          total: media.episodes,
          nextAiring: media.nextAiringEpisode,
          official: parseStreamingEpisodes(info.current.official),
          aired: info.current.aired,
        },
        n,
      ),
    [media.episodes, media.nextAiringEpisode],
  )

  const show = (res: EpisodePage, n: number, from: Source) => {
    setList((prev) => {
      const base = n === 1 ? [] : prev
      const seen = new Set(base.map((e) => e.number))
      return [...base, ...res.episodes.filter((e) => !seen.has(e.number))]
    })
    setPage(n)
    setHasNext(res.hasNextPage)
    setSource(from)
  }

  // Primeira página: MyAnimeList, depois Kitsu, depois a lista montada com dados do AniList.
  // MAL e Kitsu são pedidos juntos, para não somar as esperas quando o MAL está fora do ar.
  const loadFirst = useCallback(
    async (force: boolean) => {
      const my = ++run.current
      setLoading(true)
      setFailed(false)
      const infoP = getAniListEpisodeInfo(id).catch(() => EMPTY_INFO)
      const malP = idMal != null ? getMalEpisodes(idMal, 1, { force }).catch(() => null) : Promise.resolve(null)
      const kitsuP = idMal != null ? getKitsuEpisodes(idMal, 1).catch(() => null) : Promise.resolve(null)

      info.current = await infoP
      if (my !== run.current) return
      setOfficial(parseStreamingEpisodes(info.current.official))

      const mal = await malP
      if (my !== run.current) return
      if (ok(mal)) {
        show(mal!, 1, 'mal')
      } else {
        const kitsu = await kitsuP
        if (my !== run.current) return
        if (ok(kitsu)) show(kitsu!, 1, 'kitsu')
        else {
          const built = fromAniList(1)
          if (ok(built)) show(built, 1, 'anilist')
          else {
            setList([])
            setSource(null)
            // nenhum dado: separa "ninguém respondeu" de "ninguém tem a lista"
            setFailed(idMal != null && mal === null && kitsu === null)
          }
        }
      }
      setLoading(false)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, idMal, fromAniList],
  )

  const loadMore = async () => {
    if (!source) return
    const my = run.current
    const n = page + 1
    setLoading(true)
    setFailed(false)
    try {
      const res =
        source === 'mal'
          ? await getMalEpisodes(idMal!, n, { force: true })
          : source === 'kitsu'
            ? await getKitsuEpisodes(idMal!, n)
            : fromAniList(n)
      if (my === run.current) show(res, n, source)
    } catch {
      if (my === run.current) setFailed(true)
    }
    if (my === run.current) setLoading(false)
  }

  useEffect(() => {
    setList([])
    setPage(0)
    setSource(null)
    void loadFirst(false)
    return () => {
      run.current++
    }
  }, [loadFirst])

  return (
    <div className="episodes">
      <Summary media={media} />
      <FeedStatus state={feed.state} found={releases.size} onRetry={feed.retry} />

      {watchError && (
        <div className="error-box" role="alert">
          <p>{watchError}</p>
        </div>
      )}

      {torrent.active && (
        <div ref={playerRef} className="episode-player">
          <p className="episode-player-title">
            Episódio {torrent.active.tag} · <span className="card-sub">{torrent.active.title}</span>
          </p>
          <TorrentPlayer
            key={torrent.active.infoHash}
            infoHash={torrent.active.infoHash}
            fallbackLink={torrent.active.link}
            onStop={torrent.stop}
          />
        </div>
      )}

      {list.length === 0 ? (
        loading ? (
          <p className="hint">Carregando episódios…</p>
        ) : failed ? (
          <div className="error-box" role="alert">
            <p>Nenhuma fonte de episódios respondeu agora.</p>
            <button className="btn" onClick={() => void loadFirst(true)}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <p className="hint">Ainda não há lista de episódios para este anime.</p>
        )
      ) : (
        <>
          <ol className="episode-list">
            {list.map((e) => {
              const off = official.get(e.number)
              const title = e.title ?? off?.title ?? null
              const thumb = e.thumbnail ?? off?.thumbnail ?? null
              const release = releases.get(e.number)
              const online = feed.state.status === 'ready' && feed.state.online
              return (
                <li key={e.number} className="episode">
                  <span className="episode-number">{e.number}</span>
                  {thumb && <img className="episode-thumb" src={thumb} alt="" loading="lazy" />}
                  <div className="episode-text">
                    <span className="episode-title">{title ?? `Episódio ${e.number}`}</span>
                    {e.altTitle && <span className="episode-romaji">{e.altTitle}</span>}
                  </div>
                  <div className="episode-meta">
                    {e.filler && <span className="chip chip-warn">Filler</span>}
                    {e.recap && <span className="chip">Recap</span>}
                    {e.aired && <span>{formatDate(e.aired)}</span>}
                    {release &&
                      (online ? (
                        <button
                          className="btn btn-small btn-primary"
                          title={release.title}
                          disabled={starting !== null}
                          aria-label={`Assistir episódio ${e.number} pelo torrent`}
                          onClick={() => void watch(e.number, release)}
                        >
                          {starting === e.number ? 'Abrindo…' : '▶ Assistir'}
                        </button>
                      ) : (
                        <a className="episode-watch" title={release.title} href={release.magnet ?? release.torrentUrl}>
                          Abrir no cliente de torrent
                        </a>
                      ))}
                    {off && (
                      <a className="episode-watch" href={off.url} target="_blank" rel="noopener noreferrer">
                        Assistir na {off.site} ↗
                      </a>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
          {source && <p className="episode-source">Fonte: {SOURCE_LABEL[source]}</p>}
          {failed && (
            <div className="error-box" role="alert">
              <p>A fonte dos episódios não respondeu agora.</p>
              <button className="btn" onClick={() => void loadMore()}>
                Tentar de novo
              </button>
            </div>
          )}
          {hasNext && !failed && (
            <div className="load-more">
              <button
                className="btn"
                disabled={loading}
                onClick={() => void loadMore()}
                aria-label="Carregar mais episódios"
              >
                {loading ? 'Carregando…' : 'Carregar mais'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

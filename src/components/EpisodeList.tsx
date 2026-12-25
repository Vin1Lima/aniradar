import { Loading, SkelEpisodes } from './Skeleton'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAniListEpisodeInfo } from '../api/anilist'
import type { AniListEpisodeInfo } from '../api/anilist'
import { getMalEpisodes } from '../api/jikan'
import { getKitsuEpisodes } from '../api/kitsu'
import type { Media } from '../api/types'
import { buildAniListEpisodes, parseStreamingEpisodes } from '../lib/episodes'
import type { Episode, EpisodePage, OfficialEpisode } from '../lib/episodes'
import { loadAddons, withBuiltInAddons } from '../lib/addons'
import { desktop, isTv } from '../lib/desktop'
import { parseFeed } from '../lib/feed'
import type { FeedItem } from '../lib/feed'
import { animeDoubt } from '../lib/doubt'
import { episodeFile, isOtherAnime } from '../lib/franchise'
import { getDefaultFeed } from '../lib/feeds'
import { helperOnline, loadFeedXml } from '../lib/helper'
import { feedUrlFor, findEpisode } from '../lib/match'
import { isFinished } from '../lib/resume'
import { episodeSeen } from '../lib/seen'
import { gatherVersions } from '../lib/sources'
import type { Gathered } from '../lib/sources'
import { displayTitle } from '../lib/text'
import { useAutoPlay } from '../lib/useAutoPlay'
import type { NextOf, PlayTarget } from '../lib/useAutoPlay'
import { useList } from '../lib/useList'
import { useWatched } from '../lib/useWatched'
import { currentEpisode } from '../lib/watched'
import { fromFeed, sortVersions } from '../lib/versions'
import type { Version } from '../lib/versions'
import Countdown from './Countdown'
import LazyImg from './LazyImg'
import PlayerPanel from './PlayerPanel'
import SeenMark from './SeenMark'
import VersionList from './VersionList'

type Source = 'mal' | 'kitsu' | 'anilist'

const SOURCE_LABEL: Record<Source, string> = {
  mal: 'MyAnimeList',
  kitsu: 'Kitsu',
  anilist: 'AniList',
}

interface Props {
  media: Pick<Media, 'id' | 'idMal' | 'episodes' | 'nextAiringEpisode'> &
    Partial<Pick<Media, 'title' | 'synonyms' | 'format' | 'coverImage' | 'seasonYear'>>
  /** o episódio do link (vindo de "Continuar assistindo") */
  startAt?: string | null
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
const NO_NAMES: string[] = []
/** quanto a busca espera os nomes da franquia, se o AniList demorar */
const RELATED_WAIT_MS = 4000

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

function FeedStatus({
  state,
  found,
  hasAddons,
  onRetry,
}: {
  state: FeedState
  found: number
  hasAddons: boolean
  onRetry: () => void
}) {
  if (state.status === 'off') {
    if (hasAddons) return null
    if (isTv()) return <p className="hint episode-feed">Para assistir, adicione um add-on em Ajustes.</p>
    return (
      <p className="hint episode-feed">
        Para assistir, adicione um add-on do Stremio (como o Torrentio) ou marque um feed com “★ Abrir sempre este
        feed” na página <a href="#/torrents">Torrents</a>.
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
      {!state.online && !desktop() && ' Ligue o ajudante (npm run torrent) para assistir aqui.'}
    </p>
  )
}

export default function EpisodeList({ media, startAt }: Props) {
  const { id, idMal } = media
  const [list, setList] = useState<Episode[]>([])
  const [page, setPage] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [source, setSource] = useState<Source | null>(null)
  const [official, setOfficial] = useState<Map<number, OfficialEpisode>>(new Map())
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const info = useRef<AniListEpisodeInfo>(EMPTY_INFO)
  /** nomes dos outros animes da franquia: a fonte às vezes manda a continuação no lugar deste */
  const [related, setRelated] = useState<string[]>(NO_NAMES)
  const relatedRef = useRef<Promise<string[]>>(Promise.resolve(NO_NAMES))
  const run = useRef(0)

  const names = useMemo(
    () =>
      [media.title?.romaji, media.title?.english, ...(media.synonyms ?? [])].filter(
        (n): n is string => !!n,
      ),
    [media.title?.romaji, media.title?.english, media.synonyms],
  )
  const feed = useDefaultFeed(names[0] ?? '')
  /** as versões de um episódio no feed (também de um que a lista ainda não mostrou) */
  const inFeed = useCallback(
    (n: number): Version[] => {
      if (feed.state.status !== 'ready') return []
      const feedTitle = feed.state.title
      const items = findEpisode(feed.state.items, names, n).filter((i) => !isOtherAnime([i.title], names, related, media.seasonYear))
      return sortVersions(items.map((i) => fromFeed(i, feedTitle)))
    },
    [feed.state, names, related, media.seasonYear],
  )
  const releases = useMemo(() => {
    const found = new Map<number, Version[]>()
    for (const e of list) {
      const versions = inFeed(e.number)
      if (versions.length) found.set(e.number, versions)
    }
    return found
  }, [inFeed, list])

  // os add-ons do usuário e a Erai-raws, que é fonte embutida dos animes
  const [addons] = useState(() => withBuiltInAddons(loadAddons(localStorage)))
  const movie = media.format === 'MOVIE'
  // filme de anime não entra em "Continuar assistindo"
  const animeName = names[0] ?? 'Episódio'
  const play = useAutoPlay(
    movie
      ? undefined
      : {
          id: media.id,
          title: media.title ? displayTitle(media.title) : animeName,
          cover: media.coverImage?.large ?? '',
          total: media.episodes ?? undefined,
        },
  )

  const target = (n: number): PlayTarget => ({
    key: String(n),
    title: `${animeName} — Ep ${n}`,
    label: `o episódio ${n}`,
    ...(idMal != null ? { skip: { malId: idMal, episode: n } } : {}),
    ...(movie ? {} : { pickFile: (videos) => episodeFile(videos, n, names, info.current.related ?? NO_NAMES) }),
  })
  const gather = (n: number) => async (): Promise<Gathered> => {
    const [found, others] = await Promise.all([
      gatherVersions({ episode: n, idMal, movie, addons, feedVersions: releases.get(n) ?? inFeed(n) }),
      Promise.race([relatedRef.current, new Promise<string[]>((r) => setTimeout(() => r(NO_NAMES), RELATED_WAIT_MS))]),
    ])
    const versions = found.versions.filter((v) => !isOtherAnime([v.title, ...v.details], names, others, media.seasonYear))
    // num OVA ou especial, "OVA 1" é o próprio episódio
    if (movie || media.format === 'OVA' || media.format === 'SPECIAL') return { ...found, versions }
    return { ...found, versions: versions.map((v) => ({ ...v, doubt: animeDoubt([v.title, ...v.details], names) })) }
  }

  // o player oferece o próximo episódio se ele já saiu (o AniList diz o total e o próximo a sair)
  const nextOf: NextOf = (t) => {
    const n = Number(t.key) + 1
    if (movie || !Number.isInteger(n)) return null
    if (media.episodes != null && n > media.episodes) return null
    if (media.nextAiringEpisode && n >= media.nextAiringEpisode.episode) return null
    return { target: target(n), gather: gather(n) }
  }

  // o episódio em que a pessoa está: o último que tocou ou, sem registro aqui, o do link
  const watched = useWatched()[String(media.id)]
  const inList = useList().list[String(media.id)]
  const hereNumber = Number((watched && currentEpisode(watched, inList)) ?? startAt ?? NaN)
  const here = !movie && Number.isInteger(hereNumber) && hereNumber > 0 ? hereNumber : null
  // a lista já passou do último que tocou: o de agora ainda não começou
  const started = !watched || watched.episode === String(here)
  const finished = !!watched && started && isFinished(watched.resumeKey)
  // o mesmo episódio ou, se ele terminou, o seguinte (só se já saiu)
  const upNext =
    here === null
      ? null
      : !started
        ? nextOf(target(here - 1))
        : finished
          ? nextOf(target(here))
          : { target: target(here), gather: gather(here) }
  const canContinue =
    !!upNext && !play.active && (addons.length > 0 || inFeed(Number(upNext.target.key)).length > 0)

  // vindo de "Continuar assistindo": a sinopse e o resto da página ficam para cima
  const continueRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef(!startAt)
  useEffect(() => {
    if (scrolled.current || !canContinue) return
    scrolled.current = true
    continueRef.current?.scrollIntoView?.({ block: 'center' })
  }, [canContinue])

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
      relatedRef.current = infoP.then((data) => data.related ?? NO_NAMES)
      const malP = idMal != null ? getMalEpisodes(idMal, 1, { force }).catch(() => null) : Promise.resolve(null)
      const kitsuP = idMal != null ? getKitsuEpisodes(idMal, 1).catch(() => null) : Promise.resolve(null)

      // links oficiais e datas entram quando chegarem, sem segurar a lista
      const extras = infoP.then((data) => {
        if (my !== run.current) return
        info.current = data
        setOfficial(parseStreamingEpisodes(data.official))
        setRelated(data.related ?? NO_NAMES)
      })

      const mal = await malP
      if (my !== run.current) return
      if (ok(mal)) {
        show(mal!, 1, 'mal')
      } else {
        const kitsu = await kitsuP
        if (my !== run.current) return
        if (ok(kitsu)) show(kitsu!, 1, 'kitsu')
        else {
          await extras
          if (my !== run.current) return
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
    info.current = EMPTY_INFO
    setRelated(NO_NAMES)
    void loadFirst(false)
    return () => {
      run.current++
    }
  }, [loadFirst])

  return (
    <div className="episodes">
      <Summary media={media} />
      <FeedStatus state={feed.state} found={releases.size} hasAddons={addons.length > 0} onRetry={feed.retry} />

      {canContinue && (
        <div ref={continueRef} className="episode-continue">
          <button
            className="btn btn-primary btn-big"
            disabled={play.searching !== null || play.starting}
            onClick={() => void play.autoPlay(upNext.target, upNext.gather, nextOf)}
          >
            {play.searching === upNext.target.key
              ? 'Procurando…'
              : `▶ ${finished || !started ? 'Assistir' : 'Continuar'} Ep ${upNext.target.key}`}
          </button>
        </div>
      )}

      <PlayerPanel play={play} />

      {list.length === 0 ? (
        loading ? (
          <Loading text="Carregando episódios…">
            <SkelEpisodes />
          </Loading>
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
              const feedVersions = releases.get(e.number) ?? []
              const canChoose = addons.length > 0 || feedVersions.length > 0
              const isOpen = play.open === String(e.number)
              return (
                <li
                  key={e.number}
                  className={`episode${isOpen ? ' episode-open' : ''}${e.number === here ? ' episode-here' : ''}`}
                  aria-current={e.number === here ? 'true' : undefined}
                >
                  <span className="episode-number">{e.number}</span>
                  {thumb && <LazyImg className="episode-thumb" src={thumb} />}
                  <div className="episode-text">
                    <span className="episode-title">{title ?? `Episódio ${e.number}`}</span>
                    {e.altTitle && <span className="episode-romaji">{e.altTitle}</span>}
                  </div>
                  <div className="episode-meta">
                    {e.filler && <span className="chip chip-warn">Filler</span>}
                    {e.recap && <span className="chip">Recap</span>}
                    {e.aired && <span>{formatDate(e.aired)}</span>}
                    <SeenMark
                      seen={episodeSeen(inList, e.number, isFinished(target(e.number).title))}
                      resumeKey={target(e.number).title}
                    />
                    {canChoose && (
                      <>
                        <button
                          className="btn btn-small btn-primary"
                          disabled={play.searching !== null || play.starting}
                          aria-label={`Assistir episódio ${e.number}`}
                          title="Escolhe sozinho a melhor versão e começa a tocar"
                          onClick={() => void play.autoPlay(target(e.number), gather(e.number), nextOf)}
                        >
                          {play.searching === String(e.number) ? 'Procurando…' : '▶ Assistir'}
                        </button>
                        <button
                          className="btn btn-small"
                          aria-expanded={isOpen}
                          aria-label={`Ver versões do episódio ${e.number}`}
                          onClick={() => play.toggle(String(e.number))}
                        >
                          {isOpen ? 'Fechar' : 'Versões'}
                        </button>
                      </>
                    )}
                    {off && !isTv() && (
                      <a className="episode-watch" href={off.url} target="_blank" rel="noopener noreferrer">
                        Assistir na {off.site} ↗
                      </a>
                    )}
                  </div>
                  {isOpen && (
                    <VersionList
                      label={`Versões do episódio ${e.number}`}
                      loadKey={`${e.number}|${feedVersions.length}`}
                      gather={gather(e.number)}
                      sources={addons.map((a) => a.name)}
                      canPlay={play.helperUp}
                      desktop={play.isDesktop}
                      busy={play.starting}
                      currentKey={play.playingKey(String(e.number))}
                      onWatch={(v: Version) => play.choose(target(e.number), v, nextOf)}
                    />
                  )}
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

import { useEffect, useRef, useState } from 'react'
import { canTorrent, desktop, isTv } from './desktop'
import { helperOnline } from './helper'
import { readPrefs } from './prefs'
import { rankVersions } from './rank'
import type { Ranked } from './rank'
import { fetchParts } from './skip'
import type { SkipQuery } from './skip'
import type { Gathered } from './sources'
import { HelperOffError, useTorrent } from './useTorrent'
import type { PickFile } from './useTorrent'
import type { Version } from './versions'
import { playedFilms } from './seen'
import { recordWatched, type WatchedShow } from './watched'

/** O que vai tocar: um episódio de anime, um episódio de série ou um filme. */
export interface PlayTarget {
  /** identifica o item na tela ("3", "1:3", "movie") */
  key: string
  /** título no player e na janela do mpv */
  title: string
  /** como o item é chamado nos avisos, com artigo ("o episódio 3", "o filme") */
  label: string
  /** lugar do episódio na contagem da lista (séries, por todas as temporadas) */
  ordinal?: number
  /** filme: o número dele, para contar como visto o filme certo */
  film?: number | string
  /** como achar os trechos de pular (abertura, créditos) deste item */
  skip?: SkipQuery
  /** como achar o arquivo num pacote, quando a fonte não diz qual é */
  pickFile?: PickFile
}

/** O que vem depois (o próximo episódio) e como achar as versões dele. */
export interface NextUp {
  target: PlayTarget
  gather: () => Promise<Gathered>
}

/** Dado o que está tocando, o próximo episódio; null quando não há (ou ainda não saiu). */
export type NextOf = (target: PlayTarget) => NextUp | null

/**
 * Trocar de versão não resolve: o ajudante está desligado, a pessoa não quis usar os dados móveis (409)
 * ou falta espaço no aparelho (507).
 */
const notTheVersion = (err: unknown) =>
  err instanceof HelperOffError || [409, 507].includes((err as { status?: number } | null)?.status ?? 0)

const OLD_TV =
  'Esta TV não deixa o ViStream tocar torrents. Aqui só funcionam as versões que vêm prontas de um add-on, sem torrent.'

interface Session {
  target: PlayTarget
  /** da melhor versão para a pior: se uma travar, vai para a próxima */
  queue: Ranked[]
  index: number
}

/** No site, o ajudante local precisa estar ligado; no app ele vem junto. */
function useHelperUp(isDesktop: boolean) {
  const [up, setUp] = useState(isDesktop)
  useEffect(() => {
    if (isDesktop) return
    let alive = true
    void helperOnline().then((ok) => alive && setUp(ok))
    return () => {
      alive = false
    }
  }, [isDesktop])
  return up
}

/**
 * Tocar sozinho a melhor versão: junta as versões, dá nota, toca a primeira e, se ela não
 * achar peers, passa para a próxima. Também guarda qual lista de versões está aberta.
 * Com `show` (anime ou série, nunca filme), cada episódio que começa a tocar vai para a linha
 * "Continuar assistindo".
 */
export function useAutoPlay(show?: WatchedShow) {
  const isDesktop = desktop() !== null
  const helperUp = useHelperUp(isDesktop)
  const torrent = useTorrent()
  const [open, setOpen] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [searching, setSearching] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const playerRef = useRef<HTMLDivElement>(null)
  const nextOfRef = useRef<NextOf | null>(null)
  /** cada pedido (tocar, escolher, parar, sair da tela) invalida o que ainda estava em andamento */
  const run = useRef(0)
  const startingRef = useRef(false)
  const showRef = useRef(show)
  useEffect(() => {
    showRef.current = show
  })
  function setBusy(on: boolean) {
    startingRef.current = on
    setStarting(on)
  }

  // saiu da tela: a busca não abre mais nada, e o player que já abriu esperando o torrent fecha
  useEffect(
    () => () => {
      run.current++
      if (startingRef.current) void desktop()?.mpv.stop()
      startingRef.current = false
    },
    [],
  )

  // enquanto o primeiro torrent abre, ainda não há player na página para ouvir que a pessoa o fechou
  const stopRef = useRef(stop)
  useEffect(() => {
    stopRef.current = stop
  })
  const waiting = starting && !torrent.active
  useEffect(() => {
    if (!waiting) return
    return desktop()?.mpv.onEvent((ev) => {
      if (ev.type === 'closed') stopRef.current()
    })
  }, [waiting])

  const current = session ? session.queue[session.index] : null
  const next = session ? (nextOfRef.current?.(session.target) ?? null) : null

  /** Abre a versão no player. Devolve false se o pedido foi trocado ou cancelado no caminho. */
  async function watch(my: number, target: PlayTarget, v: Version, notice?: string) {
    // no app: o player abre (ou fica aberto) já mostrando a versão nova, e o vídeo anterior para
    // antes de o torrent dele sair (senão o mpv fecharia com erro e pareceria que o usuário fechou)
    void desktop()?.mpv.prepare({
      title: target.title,
      resumeKey: target.title,
      detail: `${v.source} · ${v.title}`,
      notice,
      next: nextOfRef.current?.(target)?.target.title,
    })
    // sem esperar: a busca dos trechos não pode atrasar o vídeo
    const bridge = desktop()?.mpv
    if (bridge?.parts) {
      const auto = !!readPrefs(localStorage).skipAuto
      // já sem trechos: os capítulos do arquivo também podem pular sozinhos
      void bridge.parts({ title: target.title, parts: [], auto })
      if (target.skip) {
        void fetchParts(target.skip).then((parts) => {
          if (my === run.current && parts.length > 0) void bridge.parts?.({ title: target.title, parts, auto })
        })
      }
    }
    const source = v.url ? { direct: v.url } : v.magnet ? { magnet: v.magnet } : { url: v.torrentUrl! }
    const opened = await torrent.watch(source, {
      title: target.title,
      link: v.magnet ?? v.torrentUrl,
      fileIdx: v.fileIdx,
      pickFile: target.pickFile,
      tag: v.title,
      ...(v.ua ? { ua: v.ua } : {}),
      ...(v.referer ? { referer: v.referer } : {}),
      ...(v.hls ? { hls: true } : {}),
    })
    if (!opened || my !== run.current) return
    if (target.film != null) playedFilms.set(target.title, { id: target.film, at: Date.now() })
    if (showRef.current) recordWatched(showRef.current, target.key, target.title, localStorage, Date.now(), target.ordinal)
    setOpen(null)
    playerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }

  /**
   * Abre a versão da vez; se ela nem abrir, passa para a seguinte, até o fim da fila. `failed` é a
   * que acabou de falhar no player.
   */
  async function tryVersions(my: number, s: Session, failed?: Ranked) {
    setBusy(true)
    setError(null)
    let { index } = s
    for (;;) {
      const { version } = s.queue[index]
      setSession({ ...s, index })
      const text = failed
        ? `“${failed.version.title}” não começou a tocar. Tentando a próxima: “${version.title}”.`
        : undefined
      if (text) setNotice(text)
      try {
        await watch(my, s.target, version, text)
        if (my === run.current) setBusy(false)
        return
      } catch (err) {
        if (my !== run.current) return
        const reason = err instanceof Error && err.message ? err.message : 'Não consegui abrir o torrent.'
        if (notTheVersion(err) || s.queue.length === 1) return giveUp(s, reason)
        if (index + 1 >= s.queue.length) return giveUp(s, noneStarted(reason))
        failed = s.queue[index]
        index++
      }
    }
  }

  const noneStarted = (reason?: string) =>
    'Nenhuma das versões começou a tocar agora. Escolha outra na lista ou tente mais tarde.' +
    (reason ? ` (Última falha: ${reason})` : '')

  /** Não há mais o que tentar: fecha o player e mostra o motivo e a lista de versões. */
  function giveUp(s: Session, message: string) {
    run.current++
    torrent.stop()
    void desktop()?.mpv.stop()
    setBusy(false)
    setSearching(null)
    setSession(null)
    setNotice(null)
    setError(message)
    setOpen(s.target.key)
  }

  /**
   * Junta as versões de todas as fontes, dá nota e toca a melhor. `nextOf` diz qual é o próximo
   * episódio, para o player oferecer.
   */
  async function autoPlay(target: PlayTarget, gather: () => Promise<Gathered>, nextOf?: NextOf, fromPlayer = false) {
    const my = ++run.current
    // uma versão ainda abrindo (troca automática) não pode aparecer no meio desta busca
    torrent.cancel()
    setBusy(false)
    nextOfRef.current = nextOf ?? null
    // pedido do player (próximo episódio): ele fica aberto mostrando a busca
    if (fromPlayer) void desktop()?.mpv.prepare({ title: target.title, resumeKey: target.title, searching: true })
    let playing = false
    setSearching(target.key)
    setError(null)
    setNotice(null)
    setOpen(null)
    try {
      const found = await gather()
      if (my !== run.current) return
      const ranked = rankVersions(
        // a TV não manda "de que página veio": vídeo que exige isso não toca nela
        found.versions.filter((v) => (v.url ? isDesktop && !(isTv() && v.referer) : canTorrent())),
        { desktop: isDesktop, tv: isTv(), preferDub: readPrefs(localStorage).ptDub },
      )
      // sem nenhuma versão, ou sem como tocar aqui (site sem ajudante): mostra a lista
      if (ranked.length === 0 || (!helperUp && !ranked.some((r) => r.version.url))) {
        if (ranked.length === 0) {
          setError(
            !canTorrent() && found.versions.length > 0
              ? OLD_TV
              : found.noAddon
              ? `Nenhum add-on seu busca filmes e séries. Adicione o Torrentio ${isTv() ? 'em Ajustes' : 'na página Torrents'}.`
              : `Nenhuma versão encontrada para ${target.label}.`,
          )
        }
        setOpen(target.key)
        return
      }
      playing = true
      await tryVersions(my, { target, queue: ranked, index: 0 })
    } catch (err) {
      if (my !== run.current) return
      setError(err instanceof Error && err.message ? err.message : 'Não consegui procurar as versões.')
    } finally {
      if (my === run.current) setSearching(null)
      // nada para tocar: o player fecha e o app mostra o aviso e a lista
      if (my === run.current && fromPlayer && !playing) {
        torrent.stop()
        setSession(null)
        void desktop()?.mpv.stop()
      }
    }
  }

  /** O player pediu o próximo episódio. */
  function playNext() {
    if (next) void autoPlay(next.target, next.gather, nextOfRef.current ?? undefined, true)
  }

  /** A versão não começou a tocar (parou de baixar ou o player deu erro): tenta a próxima da fila. */
  function onStall(reason?: string) {
    // já trocando, ou procurando o próximo: o aviso é do player que está saindo
    if (!session || startingRef.current || searching !== null) return
    const { queue, index } = session
    if (queue.length === 1) {
      giveUp(session, `Essa versão não começou a tocar. Escolha outra na lista.${reason ? ` (${reason})` : ''}`)
    } else if (index + 1 >= queue.length) giveUp(session, noneStarted(reason))
    else void tryVersions(++run.current, { ...session, index: index + 1 }, queue[index])
  }

  /** Escolha manual na lista: toca só essa, sem troca automática. */
  function choose(target: PlayTarget, v: Version, nextOf?: NextOf) {
    nextOfRef.current = nextOf ?? null
    setSearching(null)
    setNotice(null)
    void tryVersions(++run.current, { target, queue: [{ version: v, score: 0, reasons: [] }], index: 0 })
  }

  function stop() {
    run.current++
    torrent.stop()
    setBusy(false)
    setSearching(null)
    setSession(null)
    setNotice(null)
  }

  return {
    isDesktop,
    helperUp,
    active: torrent.active,
    open,
    toggle: (key: string) => setOpen((o) => (o === key ? null : key)),
    starting,
    searching,
    error,
    notice,
    session,
    current,
    /** o próximo episódio do que está tocando */
    next,
    playNext,
    playerRef,
    autoPlay,
    choose,
    stop,
    onStall,
    /** a versão tocando, se for deste item */
    playingKey: (key: string) => (session?.target.key === key ? current?.version.key : undefined),
  }
}

export type AutoPlay = ReturnType<typeof useAutoPlay>

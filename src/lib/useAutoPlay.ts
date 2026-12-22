import { useEffect, useRef, useState } from 'react'
import { desktop } from './desktop'
import { helperOnline } from './helper'
import { readPrefs } from './prefs'
import { rankVersions } from './rank'
import type { Ranked } from './rank'
import type { Gathered } from './sources'
import { useTorrent } from './useTorrent'
import type { Version } from './versions'
import { recordWatched, type WatchedShow } from './watched'

/** O que vai tocar: um episódio de anime, um episódio de série ou um filme. */
export interface PlayTarget {
  /** identifica o item na tela ("3", "1:3", "movie") */
  key: string
  /** título no player e na janela do mpv */
  title: string
  /** como o item é chamado nos avisos, com artigo ("o episódio 3", "o filme") */
  label: string
}

/** O que vem depois (o próximo episódio) e como achar as versões dele. */
export interface NextUp {
  target: PlayTarget
  gather: () => Promise<Gathered>
}

/** Dado o que está tocando, o próximo episódio; null quando não há (ou ainda não saiu). */
export type NextOf = (target: PlayTarget) => NextUp | null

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
  const showRef = useRef(show)
  useEffect(() => {
    showRef.current = show
  })
  const current = session ? session.queue[session.index] : null
  const next = session ? (nextOfRef.current?.(session.target) ?? null) : null

  async function watch(target: PlayTarget, v: Version, notice?: string) {
    // no app: o player abre (ou fica aberto) já mostrando a versão nova, e o vídeo anterior para
    // antes de o torrent dele sair (senão o mpv fecharia com erro e pareceria que o usuário fechou)
    void desktop()?.mpv.prepare({
      title: target.title,
      resumeKey: target.title,
      detail: `${v.source} · ${v.title}`,
      notice,
      next: nextOfRef.current?.(target)?.target.title,
    })
    setStarting(true)
    setError(null)
    try {
      const source = v.url ? { direct: v.url } : v.magnet ? { magnet: v.magnet } : { url: v.torrentUrl! }
      await torrent.watch(source, {
        title: target.title,
        link: v.magnet ?? v.torrentUrl,
        fileIdx: v.fileIdx,
        tag: v.title,
      })
      if (showRef.current) recordWatched(showRef.current, target.key, target.title)
      setOpen(null)
      playerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Não consegui abrir o torrent.')
    } finally {
      setStarting(false)
    }
  }

  /**
   * Junta as versões de todas as fontes, dá nota e toca a melhor. `nextOf` diz qual é o próximo
   * episódio, para o player oferecer.
   */
  async function autoPlay(target: PlayTarget, gather: () => Promise<Gathered>, nextOf?: NextOf, fromPlayer = false) {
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
      const ranked = rankVersions(
        found.versions.filter((v) => isDesktop || !v.url),
        { desktop: isDesktop, preferDub: readPrefs(localStorage).ptDub },
      )
      // sem nenhuma versão, ou sem como tocar aqui (site sem ajudante): mostra a lista
      if (ranked.length === 0 || (!helperUp && !ranked.some((r) => r.version.url))) {
        if (ranked.length === 0) {
          setError(
            found.noAddon
              ? 'Nenhum add-on seu busca filmes e séries. Adicione o Torrentio na página Torrents.'
              : `Nenhuma versão encontrada para ${target.label}.`,
          )
        }
        setOpen(target.key)
        return
      }
      setSession({ target, queue: ranked, index: 0 })
      playing = true
      await watch(target, ranked[0].version)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Não consegui procurar as versões.')
    } finally {
      setSearching(null)
      // nada para tocar: o player fecha e o app mostra o aviso e a lista
      if (fromPlayer && !playing) {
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

  /** A versão não começou a tocar a tempo: tenta a próxima da fila. */
  function onStall() {
    if (!session) return
    const failedOne = session.queue[session.index]
    const nextIndex = session.index + 1
    if (nextIndex >= session.queue.length) {
      torrent.stop()
      setSession(null)
      setNotice(null)
      setError(
        session.queue.length === 1
          ? 'Essa versão não começou a tocar. Escolha outra na lista.'
          : 'Nenhuma das versões começou a tocar agora. Escolha outra na lista ou tente mais tarde.',
      )
      setOpen(session.target.key)
      return
    }
    const next = session.queue[nextIndex]
    setSession({ ...session, index: nextIndex })
    const text = `“${failedOne.version.title}” não começou a tocar. Tentando a próxima: “${next.version.title}”.`
    setNotice(text)
    void watch(session.target, next.version, text)
  }

  /** Escolha manual na lista: toca só essa, sem troca automática. */
  function choose(target: PlayTarget, v: Version, nextOf?: NextOf) {
    nextOfRef.current = nextOf ?? null
    setNotice(null)
    setSession({ target, queue: [{ version: v, score: 0, reasons: [] }], index: 0 })
    void watch(target, v)
  }

  function stop() {
    torrent.stop()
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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PartyAction } from '../components/PartyMenu'
import PlayerView from '../components/PlayerView'
import { desktop } from '../lib/desktop'
import type { PlayerSession, PlayerWindowAction, PlayerWindowState, SkipInfo } from '../lib/desktop'
import { readFit, saveFit } from '../lib/fit'
import type { Fit } from '../lib/fit'
import { torrentInfo } from '../lib/helper'
import type { TorrentInfo } from '../lib/helper'
import { INITIAL_STATE, reachedEnd } from '../lib/playerState'
import type { PlayerCommand, PlayerState } from '../lib/playerState'
import { PARTY_OFF } from '../lib/party'
import type { PartyState } from '../lib/party'
import { usePrefs, withSubStyle } from '../lib/prefs'
import { saveResume } from '../lib/resume'
import { chapterParts, fitParts, nearlyOver } from '../lib/skip'
import type { SubStyle } from '../lib/subStyle'

const POLL_MS = 1000
const SAVE_MS = 5000

/** Tela da janela do player: o vídeo (mpv) fica por baixo, esta página desenha os controles. */
export default function Player() {
  const bridge = desktop()?.player
  const [session, setSession] = useState<PlayerSession | null>(null)
  const [state, setState] = useState<PlayerState>(INITIAL_STATE)
  const [win, setWin] = useState<PlayerWindowState>({ fullscreen: false, maximized: false })
  const [error, setError] = useState<string | null>(null)
  const [torrent, setTorrent] = useState<TorrentInfo | null>(null)
  const [skip, setSkip] = useState<SkipInfo | null>(null)
  const [prefs, savePrefs] = usePrefs()
  const [fit, setFit] = useState(() => readFit(localStorage))
  const partyBridge = desktop()?.party
  const [party, setParty] = useState<PartyState>(PARTY_OFF)
  const stateRef = useRef(state)
  stateRef.current = state
  /** este vídeo já apareceu desde que foi aberto */
  const shown = useRef(false)

  // a página inteira fica transparente para o vídeo aparecer por baixo
  useEffect(() => {
    document.documentElement.classList.add('player-page')
    return () => document.documentElement.classList.remove('player-page')
  }, [])

  useEffect(() => {
    if (!bridge) return
    let alive = true
    void bridge.session().then((r) => {
      if (!alive || !r) return
      if (r.session) setSession(r.session)
      setState(r.state)
      setWin(r.window)
      // o que chegou pelo onParts enquanto isto vinha é mais novo
      setSkip((s) => s ?? r.parts ?? null)
    })
    const offs = [
      bridge.onSession((s) => {
        // outra versão (troca automática) ou outro episódio
        shown.current = false
        setSession(s)
        // o volume e a velocidade continuam como estavam
        setState(({ volume, muted, speed }) => ({ ...INITIAL_STATE, volume, muted, speed }))
        setError(null)
        setTorrent(null)
      }),
      bridge.onState(setState),
      bridge.onEvent((ev) => {
        if (ev.type === 'error') setError(ev.message)
      }),
      bridge.onWindow(setWin),
      bridge.onParts?.(setSkip) ?? (() => {}),
    ]
    return () => {
      alive = false
      offs.forEach((off) => off())
    }
  }, [bridge])

  // a sala continua aberta entre um vídeo e outro: a janela nova pergunta como ela está
  useEffect(() => {
    if (!partyBridge) return
    let alive = true
    let news = false
    const off = partyBridge.onState((s) => {
      news = true
      setParty(s)
    })
    void partyBridge.state().then((s) => alive && !news && setParty(s))
    return () => {
      alive = false
      off()
    }
  }, [partyBridge])
  const onParty = (action: PartyAction) => void partyBridge?.[action]()

  useEffect(() => {
    document.title = session ? `${session.title} — ViStream` : 'ViStream'
  }, [session])

  // o vídeo sumiu sem outro ter sido aberto: o mpv foi reaberto no meio (travou, caiu, "Tentar de novo") e
  // volta de onde estava, não mais de onde começou. O aviso "Continuando de" já não vale
  useEffect(() => {
    if (state.started) shown.current = true
    else if (shown.current) {
      shown.current = false
      setSession((s) => (s?.start == null ? s : { ...s, start: undefined }))
    }
  }, [state.started])

  // peers e velocidade do torrent, para mostrar enquanto carrega
  const infoHash = session?.infoHash
  useEffect(() => {
    if (!infoHash) return
    let alive = true
    const poll = () =>
      torrentInfo(infoHash).then(
        (data) => alive && setTorrent(data),
        () => {},
      )
    void poll()
    const timer = setInterval(poll, POLL_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [infoHash])

  // lembra onde parou, para continuar dali na próxima vez
  const resumeKey = session?.resumeKey
  useEffect(() => {
    if (!resumeKey) return
    const save = () => {
      const s = stateRef.current
      // vídeo que parou de chegar no meio não acabou: fica guardado onde parou
      if (s.started) saveResume(resumeKey, reachedEnd(s) ? (s.duration ?? s.time) : s.time, s.duration)
    }
    const timer = setInterval(save, SAVE_MS)
    window.addEventListener('beforeunload', save)
    return () => {
      clearInterval(timer)
      window.removeEventListener('beforeunload', save)
      save()
    }
  }, [resumeKey])

  const onCommand = useCallback((cmd: PlayerCommand) => void bridge?.command(cmd), [bridge])
  // os trechos chegam a qualquer hora, e podem ser do episódio que acabou de sair
  const title = session?.title
  const { chapters, duration } = state
  const parts = useMemo(
    () => fitParts(chapterParts(chapters, duration), skip?.title === title ? (skip?.parts ?? []) : [], duration),
    [chapters, duration, skip, title],
  )
  const onSubStyle = (style: SubStyle) => {
    savePrefs(withSubStyle(prefs, style))
    onCommand({ type: 'sub-style', style })
  }
  const onFit = (value: Fit) => {
    setFit(value)
    saveFit(localStorage, value)
    onCommand({ type: 'fit', value })
  }
  const onNext = useCallback(() => {
    // nos créditos ou quase no fim, conta como visto; antes disso, a posição fica guardada
    const s = stateRef.current
    if (resumeKey && s.started && s.duration) {
      saveResume(resumeKey, reachedEnd(s) || nearlyOver(parts, s.time, s.duration) ? s.duration : s.time, s.duration)
    }
    void bridge?.next()
  }, [bridge, resumeKey, parts])
  const onWindow = useCallback((a: PlayerWindowAction) => void bridge?.window(a), [bridge])
  const onClose = useCallback(() => {
    const s = stateRef.current
    if (resumeKey && s.started) saveResume(resumeKey, s.time, s.duration)
    void bridge?.close()
  }, [bridge, resumeKey])

  if (!bridge) {
    return (
      <div className="page">
        <p className="hint">O player só abre no app ViStream para Windows.</p>
      </div>
    )
  }

  return (
    <PlayerView
      title={session?.title ?? ''}
      detail={session?.detail}
      notice={session?.notice}
      next={session?.next}
      searching={session?.searching}
      onNext={onNext}
      state={state}
      torrent={torrent}
      window={win}
      error={error}
      resumedFrom={session?.start}
      parts={parts}
      autoSkip={prefs.skipAuto}
      subStyle={prefs.sub}
      onSubStyle={onSubStyle}
      fit={fit}
      onFit={onFit}
      party={partyBridge && (prefs.discord || party.status !== 'off') ? party : undefined}
      onParty={onParty}
      onPartyAnswer={(number, ok) => void partyBridge?.answer(number, ok)}
      onCommand={onCommand}
      onWindow={onWindow}
      onClose={onClose}
    />
  )
}

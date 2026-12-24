import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import SubStyleOptions from '../components/SubStyleOptions'
import { trackLabel } from '../lib/desktop'
import { formatBytes } from '../lib/feed'
import { torrentInfo } from '../lib/helper'
import type { TorrentInfo } from '../lib/helper'
import { formatTime } from '../lib/playerState'
import type { MpvTrack } from '../lib/playerState'
import { usePrefs, withSubStyle } from '../lib/prefs'
import { saveResume } from '../lib/resume'
import { chapterParts, fitParts, nearlyOver, partAt, reachesEnd, SKIP_LABEL, UP_NEXT_SECS } from '../lib/skip'
import type { SubStyle } from '../lib/subStyle'
import type { Lines } from './subtitles'
import type { KeyHandler } from './keys'
import { useTv } from './tv'

const HIDE_MS = 5000
const SAVE_MS = 5000
const POLL_MS = 2000
const STEP = 10
const NEXT_SECS = 10
const NOTICE_MS = 6000

const SIZE = { small: 38, normal: 48, large: 62, huge: 76 }
const BACK = { shade: 'rgba(0,0,0,0.6)', solid: '#000' }

function Subs({ lines, style, raised }: { lines: Lines; style: SubStyle; raised: boolean }) {
  const text = { fontSize: SIZE[style.size ?? 'normal'], color: style.color === 'yellow' ? '#ffe94a' : '#fff' }
  const back = style.back ? { background: BACK[style.back] } : undefined
  const block = (list: string[], where: string, bottom?: number) =>
    list.length > 0 && (
      <div className={`tvp-subs tvp-subs-${where}`} style={{ ...text, ...(bottom === undefined ? {} : { bottom }) }}>
        {list.map((l) => (
          <p key={l}>
            <span style={back}>{l}</span>
          </p>
        ))}
      </div>
    )
  return (
    <>
      {block(lines.top, 'top')}
      {block(lines.bottom, 'bottom', raised ? 260 : style.raised ? 150 : 70)}
    </>
  )
}

/** O player da TV: o vídeo passa por trás da página, e isto é o que aparece por cima. */
export default function TvPlayer() {
  const { store } = useTv()
  const { session } = useSyncExternalStore(store.subscribe, store.get)
  return session ? <Screen key={session.title} /> : null
}

function Screen() {
  const { store, keys, focus, awake } = useTv()
  const { session: s, error, skip } = useSyncExternalStore(store.subscribe, store.get)
  const session = s!
  const { state, lines, notice } = useSyncExternalStore(store.subscribeView, store.view)
  const [prefs, savePrefs] = usePrefs()
  const [active, setActive] = useState(true)
  const [menu, setMenu] = useState(false)
  const [torrent, setTorrent] = useState<TorrentInfo | null>(null)
  const [gone, setGone] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [countdown, setCountdown] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLButtonElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const { title, resumeKey, next, infoHash } = session
  const { command } = store
  const problem = error ?? (gone ? 'O download parou enquanto o app estava fora da tela. Abra de novo: ele continua de onde parou.' : null)

  // a página some para o vídeo, que passa por trás, aparecer
  useEffect(() => {
    document.documentElement.classList.add('tv-playing')
    return () => document.documentElement.classList.remove('tv-playing')
  }, [])

  const poke = useCallback(() => {
    setActive(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setActive(false), HIDE_MS)
  }, [])
  useEffect(() => {
    poke()
    return () => clearTimeout(timer.current)
  }, [poke])

  const watching = state.started && !state.paused && !state.ended && !problem
  useEffect(() => {
    awake(watching || !state.started)
    return () => awake(false)
  }, [awake, watching, state.started])

  // avisos: troca automática de versão, som que a TV não toca
  const say = notice ?? session.notice
  useEffect(() => {
    if (!say) return
    setToast(say)
    const t = setTimeout(() => setToast(null), NOTICE_MS)
    return () => clearTimeout(t)
  }, [say])

  /* ---------- onde parou ---------- */
  const stateRef = useRef(state)
  stateRef.current = state
  useEffect(() => {
    if (!resumeKey) return
    const save = () => {
      const now = stateRef.current
      if (now.started) saveResume(resumeKey, now.ended ? (now.duration ?? now.time) : now.time, now.duration)
    }
    const every = setInterval(save, SAVE_MS)
    // a tecla Home não avisa que o app vai fechar: guarda ao sair da tela
    const onVisible = () => {
      if (document.hidden) {
        save()
        store.hide()
      } else store.show()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(every)
      document.removeEventListener('visibilitychange', onVisible)
      save()
    }
  }, [resumeKey, store])

  /* ---------- pessoas e velocidade, enquanto carrega ---------- */
  useEffect(() => {
    setGone(false)
    if (!infoHash) return
    let alive = true
    const poll = () =>
      torrentInfo(infoHash).then(
        (data) => alive && setTorrent(data),
        (err: unknown) => alive && (err as { status?: number } | null)?.status === 404 && stateRef.current.started && setGone(true),
      )
    void poll()
    const every = setInterval(poll, POLL_MS)
    return () => {
      alive = false
      clearInterval(every)
    }
  }, [infoHash])

  /* ---------- abertura, créditos e próximo episódio ---------- */
  const { chapters, duration } = state
  const parts = useMemo(
    () => fitParts(chapterParts(chapters, duration), skip?.title === title ? skip.parts : [], duration),
    [chapters, duration, skip, title],
  )
  const part = state.started && !state.ended && !problem ? partAt(parts, state.time) : null
  const creditsEnd = part?.kind === 'credits' && reachesEnd(part, duration ?? 0)
  const left = duration != null ? duration - state.time : null
  const upNext = !!next && state.started && !state.ended && left != null && (left <= UP_NEXT_SECS || creditsEnd)

  const goNext = useCallback(() => {
    const now = stateRef.current
    if (resumeKey && now.started && now.duration) {
      saveResume(resumeKey, now.ended || nearlyOver(parts, now.time, now.duration) ? now.duration : now.time, now.duration)
    }
    store.next()
  }, [parts, resumeKey, store])

  const offer = upNext
    ? { label: 'Próximo episódio', run: goNext }
    : part && !creditsEnd
      ? { label: SKIP_LABEL[part.kind], run: () => command({ type: 'seek', to: part.end }) }
      : null

  const auto = skip?.title === title && skip.auto
  const skipped = useRef<Record<string, true>>({})
  useEffect(() => {
    if (!auto || !part?.exact || part.kind === 'credits') return
    const key = `${part.kind}:${part.start}`
    if (skipped.current[key]) return
    skipped.current[key] = true
    setToast(part.kind === 'intro' ? 'Abertura pulada' : 'Recapitulação pulada')
    command({ type: 'seek', to: part.end })
    const t = setTimeout(() => setToast(null), NOTICE_MS)
    return () => clearTimeout(t)
  }, [auto, part, command])

  // acabou: passa para o próximo sozinho; sem próximo, volta para a página
  const ended = state.ended && !problem
  useEffect(() => {
    if (!ended) return setCountdown(null)
    if (!next) return store.leave()
    setMenu(false)
    setCountdown(NEXT_SECS)
    const every = setInterval(() => setCountdown((c) => (c == null ? null : c - 1)), 1000)
    return () => clearInterval(every)
  }, [ended, next, store])
  useEffect(() => {
    if (countdown !== null && countdown <= 0) {
      setCountdown(null)
      goNext()
    }
  }, [countdown, goNext])

  /* ---------- controle remoto ---------- */
  const searching = !!session.searching
  const loading = !problem && !state.ended && (!state.started || state.buffering || state.seeking)
  const shown = state.started && !problem && !state.ended && (active || state.paused || menu)
  const card = !!problem || ended

  const onKey: KeyHandler = (key) => {
    if (menu) {
      poke()
      if (key !== 'back') return false
      setMenu(false)
      return true
    }
    if (key === 'back' || key === 'stop') store.leave()
    else if (card) return false
    else if (!state.started) return true
    else if (key === 'playpause') command({ type: 'toggle-pause' })
    else if (key === 'play' || key === 'pause') command({ type: 'pause', value: key === 'pause' })
    else if (key === 'rewind' || key === 'forward') command({ type: 'seek-by', by: key === 'forward' ? 3 * STEP : -3 * STEP })
    else if (key === 'next') {
      if (next) goNext()
    } else if (key === 'prev') command({ type: 'seek', to: 0 })
    else {
      const on = document.activeElement
      const onBar = !shown || on === bar.current || on === root.current
      if (!onBar) {
        poke()
        // do botão de pular ou do próximo, para baixo é a barra
        if (on === action.current && key === 'down') bar.current?.focus()
        else return false
      } else if (key === 'left' || key === 'right') command({ type: 'seek-by', by: key === 'right' ? STEP : -STEP })
      else if (key === 'ok') {
        if (offer && !shown) {
          offer.run()
          return true
        }
        command({ type: 'toggle-pause' })
      } else if (shown && key === 'up') action.current?.focus()
      else if (shown && key === 'down') root.current?.querySelector<HTMLElement>('.tvp-buttons button')?.focus()
    }
    poke()
    return true
  }
  const keyRef = useRef(onKey)
  keyRef.current = onKey
  useEffect(() => keys.push((key, e) => keyRef.current(key, e)), [keys])

  // o foco acompanha o que está na tela: barra, menu ou aviso
  useEffect(() => {
    if (menu || card) {
      focus.ensure()
      return
    }
    const holder = shown ? bar.current : root.current
    const now = document.activeElement
    if (!shown || !root.current?.contains(now) || now === root.current) holder?.focus()
  }, [shown, menu, card, focus])

  const stats = torrent?.ready
    ? `${torrent.numPeers} ${torrent.numPeers === 1 ? 'pessoa enviando' : 'pessoas enviando'} · ${formatBytes(torrent.downloadSpeed)}/s`
    : null
  const status = searching
    ? 'Procurando a melhor versão…'
    : torrent && !torrent.ready
      ? 'Procurando quem tem este vídeo…'
      : state.started
        ? 'Carregando…'
        : 'Abrindo o vídeo…'
  const done = duration ? Math.min(100, (state.time / duration) * 100) : 0

  return (
    <div ref={root} className="tvp" data-scope data-holder tabIndex={-1} aria-label="Player">
      {!state.started && <div className="tvp-dark" />}
      <Subs lines={lines} style={prefs.sub ?? {}} raised={shown} />

      {loading && (
        <div className="tvp-center">
          <span className="tvp-spinner" aria-hidden />
          <p role="status">{status}</p>
          {stats && !searching && <p className="tvp-detail">{stats}</p>}
        </div>
      )}

      {toast && !card && <p className="tvp-toast" role="status">{toast}</p>}

      {problem && (
        <div className="tvp-card" role="alert" data-scope>
          <p className="tvp-card-title">Não deu para tocar</p>
          <p>{problem}</p>
          <button className="btn btn-primary" onClick={store.leave}>
            Voltar
          </button>
        </div>
      )}

      {ended && next && (
        <div className="tvp-card" data-scope>
          <p className="tvp-card-title">Próximo: {next}</p>
          {countdown != null && <p role="status">Começa em {countdown} s</p>}
          <button className="btn btn-primary" onClick={goNext}>
            Assistir agora
          </button>
          <button className="btn" onClick={() => command({ type: 'seek', to: 0 })}>
            Ver de novo
          </button>
          <button className="btn" onClick={store.leave}>
            Sair do player
          </button>
        </div>
      )}

      {offer && !menu && (
        <button ref={action} className={`tvp-offer${shown ? '' : ' tvp-offer-ready'}`} onClick={offer.run}>
          {offer.label}
          {!shown && <span className="tvp-ok">OK</span>}
        </button>
      )}

      {(shown || !state.started) && !card && (
        <header className="tvp-top">
          <h1>{title}</h1>
          {session.detail && <p>{session.detail}</p>}
        </header>
      )}

      {shown && (
        <footer className="tvp-controls tvp-controls-on">
          <div className="tvp-line">
            <span className="tvp-time">{state.paused ? 'Pausado · ' : ''}{formatTime(state.time)}</span>
            <button ref={bar} className="tvp-bar" aria-label={`Posição do vídeo: ${formatTime(state.time)} de ${formatTime(duration)}`}>
              <span className="tvp-bar-done" style={{ width: `${done}%` }} />
              <span className="tvp-bar-knob" style={{ left: `${done}%` }} />
            </button>
            <span className="tvp-time">{formatTime(duration)}</span>
          </div>
          <div className="tvp-buttons">
            <button className="btn" onClick={() => setMenu(true)}>
              Áudio e legendas
            </button>
            <button className="btn" onClick={() => command({ type: 'seek', to: 0 })}>
              Do começo
            </button>
            {next && (
              <button className="btn" onClick={goNext}>
                Próximo episódio
              </button>
            )}
          </div>
        </footer>
      )}

      {menu && (
        <Tracks
          tracks={state.tracks}
          delay={state.subDelay}
          style={prefs.sub ?? {}}
          onStyle={(style) => savePrefs(withSubStyle(prefs, style))}
        />
      )}
    </div>
  )
}

function Tracks({ tracks, delay, style, onStyle }: { tracks: MpvTrack[]; delay: number; style: SubStyle; onStyle: (s: SubStyle) => void }) {
  const { command } = useTv().store
  const audio = tracks.filter((t) => t.type === 'audio')
  const subs = tracks.filter((t) => t.type === 'sub')
  const on = subs.some((t) => t.selected)
  const option = (t: MpvTrack, kind: 'audio' | 'sub') => (
    <button key={t.id} className="tvp-option" aria-pressed={t.selected} onClick={() => command({ type: 'track', kind, id: t.id })}>
      {trackLabel(t)}
    </button>
  )
  return (
    <div className="tvp-menu" role="dialog" aria-label="Áudio e legendas" data-scope>
      <div className="tvp-column" data-scroll>
        <h2>Áudio</h2>
        {audio.length === 0 && <p className="hint">Este vídeo tem um áudio só.</p>}
        {audio.map((t) => option(t, 'audio'))}
      </div>
      <div className="tvp-column" data-scroll>
        <h2>Legendas</h2>
        <button className="tvp-option" aria-pressed={!on} onClick={() => command({ type: 'track', kind: 'sub', id: null })}>
          Desligadas
        </button>
        {subs.map((t) => option(t, 'sub'))}
      </div>
      {on && (
        <div className="tvp-column tvp-column-wide" data-scroll>
          <h2>Ajustes da legenda</h2>
          <div className="tvp-delay">
            <button className="vp-chip" onClick={() => command({ type: 'sub-delay', value: delay - 0.5 })}>
              Adiantar
            </button>
            <output>{delay === 0 ? 'No tempo certo' : `${delay > 0 ? '+' : ''}${delay.toFixed(1).replace('.', ',')} s`}</output>
            <button className="vp-chip" onClick={() => command({ type: 'sub-delay', value: delay + 0.5 })}>
              Atrasar
            </button>
          </div>
          <SubStyleOptions value={style} onChange={onStyle} />
        </div>
      )}
    </div>
  )
}

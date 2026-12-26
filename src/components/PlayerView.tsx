import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { trackLabel } from '../lib/desktop'
import type { PlayerWindowAction, PlayerWindowState } from '../lib/desktop'
import { formatBytes } from '../lib/feed'
import { FIT_LABEL, nextFit } from '../lib/fit'
import type { Fit } from '../lib/fit'
import type { TorrentInfo } from '../lib/helper'
import { formatTime, MAX_VOLUME, reachedEnd, SPEEDS } from '../lib/playerState'
import type { PlayerCommand, PlayerState, TimeRange } from '../lib/playerState'
import { partAt, reachesEnd, SKIP_LABEL, UP_NEXT_SECS } from '../lib/skip'
import type { FittedPart, SkipKind } from '../lib/skip'
import type { PartyState } from '../lib/party'
import type { SubStyle } from '../lib/subStyle'
import PartyAsk from './PartyAsk'
import PartyMenu from './PartyMenu'
import type { PartyAction } from './PartyMenu'
import SubStyleOptions from './SubStyleOptions'

/** Some com os controles depois deste tempo parado (vídeo tocando). */
export const IDLE_MS = 2800
const CLICK_MS = 220
const RESUME_TOAST_MS = 9000
const SKIPPED_TOAST_MS = 5000
const FIT_TOAST_MS = 1800
const NO_PARTS: FittedPart[] = []
const SKIPPED: Record<SkipKind, [done: string, undo: string]> = {
  intro: ['Abertura pulada', 'Ver a abertura'],
  recap: ['Recapitulação pulada', 'Ver a recapitulação'],
  credits: ['Créditos pulados', 'Ver os créditos'],
}
/** No fim, o próximo começa sozinho depois desta contagem. */
export const AUTO_NEXT_SECS = 10

interface Props {
  title: string
  /** a versão que está tocando (fonte e arquivo) */
  detail?: string
  /** aviso do app, como a troca automática de versão */
  notice?: string
  /** título do próximo episódio, se houver */
  next?: string
  /** o app ainda procura as versões deste vídeo */
  searching?: boolean
  onNext?: () => void
  state: PlayerState
  /** torrent tocando: peers, velocidade, quanto baixou */
  torrent: TorrentInfo | null
  window: PlayerWindowState
  error: string | null
  /** o vídeo começou daqui (continuar de onde parou) */
  resumedFrom?: number
  /** trechos que dá para pular neste vídeo */
  parts?: FittedPart[]
  /** pular abertura e recapitulação sem perguntar */
  autoSkip?: boolean
  /** aparência da legenda; sem onSubStyle o menu não oferece */
  subStyle?: SubStyle
  onSubStyle?: (style: SubStyle) => void
  /** quanto da tela a imagem ocupa; o botão só aparece quando sobram faixas (state.bars) */
  fit?: Fit
  onFit?: (fit: Fit) => void
  /** a sala dos amigos; ausente: sem o botão */
  party?: PartyState
  onParty?: (action: PartyAction) => void
  onPartyAnswer?: (number: number, ok: boolean) => void
  onCommand: (cmd: PlayerCommand) => void
  onWindow: (action: PlayerWindowAction) => void
  onClose: () => void
}

/* ---------- ícones (traço, como os do menu) ---------- */
function Icon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}
const PlayIcon = () => (
  <Icon size={26}>
    <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
  </Icon>
)
const PauseIcon = () => (
  <Icon size={26}>
    <path d="M7.5 5v14M16.5 5v14" strokeWidth={3} />
  </Icon>
)
const BackIcon = () => (
  <Icon>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
)
const Rewind = () => (
  <Icon>
    <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
    <text x="12" y="15.2" fontSize="7.5" textAnchor="middle" fill="currentColor" stroke="none" fontWeight="700">
      10
    </text>
  </Icon>
)
const Forward = () => (
  <Icon>
    <path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5" />
    <text x="12" y="15.2" fontSize="7.5" textAnchor="middle" fill="currentColor" stroke="none" fontWeight="700">
      10
    </text>
  </Icon>
)
const VolumeIcon = ({ level }: { level: 'mute' | 'low' | 'high' }) => (
  <Icon>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
    {level === 'mute' && <path d="M16 9.5l5 5M21 9.5l-5 5" />}
    {level !== 'mute' && <path d="M15.5 9a4 4 0 0 1 0 6" />}
    {level === 'high' && <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />}
  </Icon>
)
const TracksIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M7 11.5h3M12.5 11.5H17M7 15h6M15.5 15H17" />
  </Icon>
)
/** as setas empurram a imagem para as bordas; cheia, o quadro fica pintado */
const FitIcon = ({ fit }: { fit: Fit }) => (
  <Icon>
    <rect x="2.5" y="6" width="19" height="12" rx="2" fill={fit === 'fill' ? 'currentColor' : 'none'} />
    {fit === 'whole' && <path d="M7.5 6v12M16.5 6v12" />}
    {fit === 'wide' && <path d="M5.5 6v12M18.5 6v12" />}
  </Icon>
)
const PartyIcon = () => (
  <Icon>
    <circle cx="9" cy="8.5" r="3.5" />
    <path d="M2.5 19.5a6.5 6.5 0 0 1 13 0M16 5.4a3.5 3.5 0 0 1 0 6.2M18.5 14.4a6.5 6.5 0 0 1 3 5.1" />
  </Icon>
)
const FullIcon = ({ on }: { on: boolean }) => (
  <Icon>
    {on ? (
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    ) : (
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    )}
  </Icon>
)
const MinIcon = () => (
  <Icon size={18}>
    <path d="M5 12h14" />
  </Icon>
)
const MaxIcon = ({ on }: { on: boolean }) => (
  <Icon size={18}>
    {on ? (
      <>
        <rect x="5" y="8" width="11" height="11" rx="1" />
        <path d="M8 5h11v11" />
      </>
    ) : (
      <rect x="5" y="5" width="14" height="14" rx="1" />
    )}
  </Icon>
)
const NextIcon = () => (
  <Icon>
    <path d="M5 5v14l10-7z" fill="currentColor" />
    <path d="M18.5 5v14" strokeWidth={2.4} />
  </Icon>
)
const CloseIcon = () => (
  <Icon size={18}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)

/* ---------- barra de tempo com os trechos já baixados ---------- */
function SeekBar({
  time,
  duration,
  buffered,
  onSeek,
}: {
  time: number
  duration: number | null
  buffered: TimeRange[]
  onSeek: (to: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const total = duration && duration > 0 ? duration : null

  const at = (e: ReactPointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    return total ? f * total : 0
  }
  const pct = (t: number) => (total ? `${Math.min(100, (t / total) * 100)}%` : '0%')
  const shown = drag ?? time

  return (
    <div
      ref={ref}
      className={`vp-seek${drag != null ? ' vp-seek-drag' : ''}`}
      role="slider"
      tabIndex={-1}
      aria-label="Posição do vídeo"
      aria-valuemin={0}
      aria-valuemax={Math.round(total ?? 0)}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={`${formatTime(shown)} de ${formatTime(total)}`}
      onPointerDown={(e) => {
        if (!total) return
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag(at(e))
      }}
      onPointerMove={(e) => {
        if (!total) return
        const t = at(e)
        setHover(t)
        if (drag != null) setDrag(t)
      }}
      onPointerUp={(e) => {
        if (drag == null) return
        onSeek(at(e))
        setDrag(null)
      }}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
    >
      <div className="vp-seek-track">
        {total &&
          buffered.map((r) => (
            <span
              key={`${r.start}-${r.end}`}
              className="vp-seek-buffered"
              style={{ left: pct(r.start), width: `calc(${pct(r.end)} - ${pct(r.start)})` }}
            />
          ))}
        <span className="vp-seek-played" style={{ width: pct(shown) }} />
      </div>
      <span className="vp-seek-thumb" style={{ left: pct(shown) }} />
      {hover != null && total && (
        <span className="vp-seek-tip" style={{ left: pct(drag ?? hover) }}>
          {formatTime(drag ?? hover)}
        </span>
      )}
    </div>
  )
}

/* ---------- áudio, legendas, atraso e velocidade ---------- */
function TracksMenu({ state, subStyle, onSubStyle, onCommand }: Pick<Props, 'state' | 'subStyle' | 'onSubStyle' | 'onCommand'>) {
  const audio = state.tracks.filter((t) => t.type === 'audio')
  const subs = state.tracks.filter((t) => t.type === 'sub')
  const subOn = subs.some((t) => t.selected)
  return (
    <div className="vp-menu" role="dialog" aria-label="Áudio e legendas" onClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <section>
        <h3>Áudio</h3>
        {audio.length === 0 && <p className="vp-menu-empty">Sem faixas de áudio.</p>}
        {audio.map((t) => (
          <button
            key={t.id}
            className="vp-option"
            aria-pressed={t.selected}
            onClick={() => onCommand({ type: 'track', kind: 'audio', id: t.id })}
          >
            {trackLabel(t)}
          </button>
        ))}
      </section>
      <section>
        <h3>Legendas</h3>
        <button
          className="vp-option"
          aria-pressed={!subOn}
          onClick={() => onCommand({ type: 'track', kind: 'sub', id: null })}
        >
          Desligadas
        </button>
        {subs.map((t) => (
          <button
            key={t.id}
            className="vp-option"
            aria-pressed={t.selected}
            onClick={() => onCommand({ type: 'track', kind: 'sub', id: t.id })}
          >
            {trackLabel(t)}
          </button>
        ))}
        {subOn && (
          <div className="vp-delay">
            <span>Atraso da legenda</span>
            <button
              className="vp-small"
              aria-label="Adiantar a legenda"
              onClick={() => onCommand({ type: 'sub-delay', value: state.subDelay - 0.1 })}
            >
              −
            </button>
            <output>{`${state.subDelay > 0 ? '+' : ''}${state.subDelay.toFixed(1)} s`}</output>
            <button
              className="vp-small"
              aria-label="Atrasar a legenda"
              onClick={() => onCommand({ type: 'sub-delay', value: state.subDelay + 0.1 })}
            >
              +
            </button>
          </div>
        )}
      </section>
      {subOn && onSubStyle && (
        <section className="vp-wide">
          <h3>Aparência da legenda</h3>
          <SubStyleOptions value={subStyle ?? {}} onChange={onSubStyle} />
        </section>
      )}
      <section className="vp-wide vp-speeds">
        <h3>Velocidade</h3>
        <div>
          {SPEEDS.map((s) => (
            <button
              key={s}
              className="vp-chip"
              aria-pressed={Math.abs(state.speed - s) < 0.01}
              onClick={() => onCommand({ type: 'speed', value: s })}
            >
              {s === 1 ? 'Normal' : `${String(s).replace('.', ',')}×`}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

/** O que aparece no meio enquanto o vídeo não toca. */
function loadingText(
  state: PlayerState,
  torrent: TorrentInfo | null,
  searching = false,
): { title: string; percent?: string; detail?: string } {
  if (searching && !torrent) return { title: 'Procurando a melhor versão…' }
  const stats = torrent?.ready
    ? `${torrent.numPeers} ${torrent.numPeers === 1 ? 'peer' : 'peers'} · ${formatBytes(torrent.downloadSpeed)}/s`
    : undefined
  if (torrent && !torrent.ready) return { title: 'Procurando peers…', detail: 'Buscando quem tem este vídeo' }
  if (state.buffering && state.bufferPercent != null) {
    return { title: 'Carregando…', percent: `${Math.round(state.bufferPercent)}%`, detail: stats }
  }
  return { title: state.started ? 'Carregando…' : 'Abrindo o vídeo…', detail: stats }
}

const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  // a barra de volume fica com o foco depois de usada, mas ninguém digita nela
  !(el instanceof HTMLInputElement && el.type === 'range') &&
  (el.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName))

export default function PlayerView({
  title,
  detail,
  notice,
  next,
  searching,
  onNext,
  state,
  torrent,
  window: win,
  error,
  resumedFrom,
  parts = NO_PARTS,
  autoSkip,
  subStyle,
  onSubStyle,
  fit = 'whole',
  onFit,
  party,
  onParty,
  onPartyAnswer,
  onCommand,
  onWindow,
  onClose,
}: Props) {
  const [active, setActive] = useState(true)
  const [menu, setMenu] = useState<'tracks' | 'party' | null>(null)
  const toggleMenu = (name: 'tracks' | 'party') => setMenu((m) => (m === name ? null : name))
  const [toast, setToast] = useState(false)
  const [showNotice, setShowNotice] = useState(!!notice)
  const [fitToast, setFitToast] = useState(false)
  // aviso do próximo: dispensado pelo usuário, e a contagem no fim
  const [dismissed, setDismissed] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(null)
  const hasNext = !!next && !!onNext
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const poke = useCallback(() => {
    setActive(true)
    if (idleTimer.current) clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setActive(false), IDLE_MS)
  }, [])

  useEffect(() => {
    poke()
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current)
      if (clickTimer.current) clearTimeout(clickTimer.current)
    }
  }, [poke])

  // "Continuando de": o tempo do aviso conta de quando o vídeo aparece (torrent leva mais que isso para começar),
  // e de novo quando outra versão (troca automática) recomeça do mesmo ponto
  const resumed = resumedFrom != null && state.started
  useEffect(() => {
    setToast(resumed)
    if (!resumed) return
    const t = setTimeout(() => setToast(false), RESUME_TOAST_MS)
    return () => clearTimeout(t)
  }, [resumed, resumedFrom])

  useEffect(() => {
    setShowNotice(!!notice)
    if (!notice) return
    const t = setTimeout(() => setShowNotice(false), RESUME_TOAST_MS)
    return () => clearTimeout(t)
  }, [notice])

  const changeFit = useCallback(() => {
    if (!state.bars || !onFit) return
    onFit(nextFit(fit))
    setFitToast(true)
  }, [fit, onFit, state.bars])
  useEffect(() => {
    if (!fitToast) return
    const t = setTimeout(() => setFitToast(false), FIT_TOAST_MS)
    return () => clearTimeout(t)
  }, [fitToast, fit])

  // o mpv também diz "fim" quando o vídeo deixa de chegar no meio: só é o fim com o tempo no fim
  const over = reachedEnd(state)
  const cutShort = state.ended && !over
  const part = state.started && !state.ended && !error ? partAt(parts, state.time) : null
  // créditos que vão até o fim: em vez de pular, o próximo episódio é oferecido mais cedo
  const creditsEnd = part?.kind === 'credits' && reachesEnd(part, state.duration ?? 0)

  // pular sozinho: uma vez por trecho em cada vídeo, para dar para voltar e ver
  const [skipped, setSkipped] = useState<FittedPart | null>(null)
  const skippedKeys = useRef(new Set<string>())
  useEffect(() => {
    skippedKeys.current.clear()
    setSkipped(null)
  }, [title])
  useEffect(() => {
    if (!autoSkip || !part?.exact || part.kind === 'credits') return
    const key = `${part.kind}:${part.start}`
    if (skippedKeys.current.has(key)) return
    skippedKeys.current.add(key)
    setSkipped(part)
    onCommand({ type: 'seek', to: part.end })
  }, [autoSkip, part, onCommand, title])
  useEffect(() => {
    if (!skipped) return
    const t = setTimeout(() => setSkipped(null), SKIPPED_TOAST_MS)
    return () => clearTimeout(t)
  }, [skipped])

  // outro vídeo: o aviso do próximo volta a valer
  useEffect(() => {
    setDismissed(false)
    setCountdown(null)
  }, [title])

  // acabou: conta e passa sozinho para o próximo (dá para cancelar)
  useEffect(() => {
    if (!over || !hasNext || dismissed) {
      setCountdown(null)
      return
    }
    setCountdown(AUTO_NEXT_SECS)
    const timer = setInterval(() => setCountdown((c) => (c == null ? null : c - 1)), 1000)
    return () => clearInterval(timer)
  }, [over, hasNext, dismissed, title])

  useEffect(() => {
    if (countdown === 0) {
      setCountdown(null)
      onNext?.()
    }
  }, [countdown, onNext])

  const volume = state.muted ? 0 : state.volume
  const setVolume = useCallback(
    (v: number) => {
      onCommand({ type: 'volume', value: v })
      if (state.muted && v > 0) onCommand({ type: 'mute', value: false })
    },
    [onCommand, state.muted],
  )

  // atalhos de teclado (os mesmos de outros players)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editable(e.target) || e.ctrlKey || e.altKey || e.metaKey) return
      poke()
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const step = e.shiftKey ? 60 : 10
      const actions: Record<string, () => void> = {
        ' ': () => onCommand({ type: 'toggle-pause' }),
        k: () => onCommand({ type: 'toggle-pause' }),
        ArrowLeft: () => onCommand({ type: 'seek-by', by: -step }),
        j: () => onCommand({ type: 'seek-by', by: -step }),
        ArrowRight: () => onCommand({ type: 'seek-by', by: step }),
        l: () => onCommand({ type: 'seek-by', by: step }),
        ArrowUp: () => setVolume(Math.min(MAX_VOLUME, volume + 5)),
        ArrowDown: () => setVolume(Math.max(0, volume - 5)),
        m: () => onCommand({ type: 'mute', value: !state.muted }),
        f: () => onWindow('fullscreen'),
        z: changeFit,
        // sem o menu do Electron o F11 chega aqui: vale o mesmo que o F, pelo caminho que o app acompanha
        F11: () => onWindow('fullscreen'),
        Escape: () => (menu ? setMenu(null) : win.fullscreen && onWindow('exit-fullscreen')),
        Backspace: () => onClose(),
      }
      if (key === 'n' && e.shiftKey && hasNext) actions.n = () => onNext?.()
      if (part && !creditsEnd) actions.s = () => onCommand({ type: 'seek', to: part.end })
      else if (creditsEnd && hasNext) actions.s = () => onNext?.()
      const run = actions[key]
      if (!run) return
      // espaço num botão focado não deve "clicar" o botão também
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [changeFit, creditsEnd, part, hasNext, menu, onClose, onCommand, onNext, onWindow, poke, setVolume, state.muted, volume, win.fullscreen])

  const loading = !error && !state.ended && (!state.started || state.buffering)
  // com erro o mpv já não desenha nada (fechou): sem o fundo escuro, a janela transparente mostraria a área de trabalho
  const videoShown = state.started && !error
  const show = active || state.paused || loading || !!menu || state.ended || !!error
  const level = volume === 0 ? 'mute' : volume < 50 ? 'low' : 'high'
  const lt = loadingText(state, torrent, searching)
  const remaining = state.duration != null ? state.duration - state.time : null
  const upNext =
    hasNext && state.started && !state.ended && !dismissed && remaining != null && (remaining <= UP_NEXT_SECS || creditsEnd)

  // um clique pausa; dois cliques seguidos põem em tela cheia (sem pausar)
  const onSurfaceClick = () => {
    if (menu) {
      setMenu(null)
      return
    }
    if (clickTimer.current) {
      clearTimeout(clickTimer.current)
      clickTimer.current = null
      onWindow('fullscreen')
      return
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null
      if (state.started) onCommand({ type: 'toggle-pause' })
    }, CLICK_MS)
  }

  return (
    <div
      className={`vplayer${videoShown ? ' vp-started' : ''}${show ? '' : ' vp-idle'}`}
      onPointerMove={poke}
      onWheel={(e) => setVolume(Math.min(MAX_VOLUME, Math.max(0, volume + (e.deltaY < 0 ? 5 : -5))))}
    >
      <div className="vp-surface" onClick={onSurfaceClick} aria-hidden="true" />

      {loading && (
        <div className="vp-center">
          <span className="vp-bulb" aria-hidden="true" />
          {/* o leitor de tela ouve só a mudança de etapa, não a porcentagem e a velocidade a cada segundo */}
          <p className="vp-center-title" role="status">
            {lt.title}
            {lt.percent && <span aria-hidden="true"> {lt.percent}</span>}
          </p>
          {lt.detail && <p className="vp-center-detail">{lt.detail}</p>}
        </div>
      )}

      {error && (
        <div className="vp-center vp-card" role="alert">
          <p className="vp-center-title">Não deu para tocar</p>
          <p className="vp-center-detail">{error}</p>
          <button className="btn btn-primary" onClick={onClose}>
            Voltar
          </button>
        </div>
      )}

      {cutShort && !error && (
        <div className="vp-center vp-card" role="alert">
          <p className="vp-center-title">O vídeo parou de chegar</p>
          <p className="vp-center-detail">Parou em {formatTime(state.time)}, antes do fim. Dá para tentar de novo do mesmo ponto.</p>
          <div className="vp-card-actions">
            <button className="btn btn-primary" onClick={() => onCommand({ type: 'retry' })}>
              Tentar de novo
            </button>
            <button className="btn" onClick={onClose}>
              Voltar ao ViStream
            </button>
          </div>
        </div>
      )}

      {over && !error && (
        <div className="vp-center vp-card">
          <p className="vp-center-title">{hasNext ? 'Fim do episódio' : 'Fim'}</p>
          {hasNext && (
            <p className="vp-center-detail" role="status">
              Próximo: {next}
              {countdown != null && (
                <>
                  <span aria-hidden="true"> · começa em {countdown} s</span>
                  <span className="sr-only">. Começa em {AUTO_NEXT_SECS} segundos.</span>
                </>
              )}
            </p>
          )}
          <div className="vp-card-actions">
            {hasNext && (
              <button className="btn btn-primary" onClick={onNext}>
                Assistir o próximo
              </button>
            )}
            {countdown != null && (
              <button className="btn" onClick={() => setDismissed(true)}>
                Cancelar
              </button>
            )}
            <button
              className="btn"
              onClick={() => {
                onCommand({ type: 'seek', to: 0 })
                onCommand({ type: 'pause', value: false })
              }}
            >
              Ver de novo
            </button>
            <button className={`btn${hasNext ? '' : ' btn-primary'}`} onClick={onClose}>
              Voltar ao ViStream
            </button>
          </div>
        </div>
      )}

      {part && !creditsEnd && !upNext && (
        <button className="btn btn-primary vp-skip" title={`${SKIP_LABEL[part.kind]} (S)`} onClick={() => onCommand({ type: 'seek', to: part.end })}>
          {SKIP_LABEL[part.kind]}
        </button>
      )}

      {upNext && (
        <div className="vp-upnext" role="status">
          <p>
            <span>Próximo</span>
            {next}
          </p>
          <button className="btn btn-primary btn-small" onClick={onNext}>
            Assistir agora
          </button>
          <button className="vp-win" aria-label="Dispensar o próximo episódio" onClick={() => setDismissed(true)}>
            <CloseIcon />
          </button>
        </div>
      )}

      <header className={`vp-top${show ? '' : ' vp-hidden'}`}>
        <button className="vp-btn vp-back" onClick={onClose} aria-label="Sair do player" title="Voltar ao ViStream (Backspace)">
          <BackIcon />
        </button>
        <div className="vp-heading">
          <h1 className="vp-title">{title}</h1>
          {detail && <p className="vp-detail">{detail}</p>}
        </div>
        {!win.fullscreen && (
          <div className="vp-window">
            <button className="vp-win" aria-label="Minimizar" onClick={() => onWindow('minimize')}>
              <MinIcon />
            </button>
            <button
              className="vp-win"
              aria-label={win.maximized ? 'Restaurar' : 'Maximizar'}
              onClick={() => onWindow('maximize')}
            >
              <MaxIcon on={win.maximized} />
            </button>
            <button className="vp-win vp-win-close" aria-label="Fechar o player" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
        )}
      </header>

      {skipped && (
        <div className="vp-toast" role="status">
          {SKIPPED[skipped.kind][0]}
          <button
            className="vp-link"
            onClick={() => {
              onCommand({ type: 'seek', to: skipped.start })
              setSkipped(null)
            }}
          >
            {SKIPPED[skipped.kind][1]}
          </button>
        </div>
      )}

      {toast && !skipped && resumed && (
        <div className="vp-toast" role="status">
          Continuando de {formatTime(resumedFrom)}
          <button
            className="vp-link"
            onClick={() => {
              onCommand({ type: 'seek', to: 0 })
              setToast(false)
            }}
          >
            Começar do início
          </button>
        </div>
      )}

      {fitToast ? (
        <p className="vp-notice" role="status">
          {FIT_LABEL[fit]}
        </p>
      ) : (
        showNotice &&
        notice && (
          <p className="vp-notice" role="status">
            {notice}
          </p>
        )
      )}

      {menu === 'tracks' && <TracksMenu state={state} subStyle={subStyle} onSubStyle={onSubStyle} onCommand={onCommand} />}
      {party?.asking && onPartyAnswer && <PartyAsk asking={party.asking} onAnswer={onPartyAnswer} />}
      {menu === 'party' && party && onParty && <PartyMenu state={party} onAction={onParty} />}

      <footer className={`vp-bottom${show ? '' : ' vp-hidden'}`}>
        <SeekBar
          time={state.time}
          duration={state.duration}
          buffered={state.buffered}
          onSeek={(to) => onCommand({ type: 'seek', to })}
        />
        <div className="vp-controls">
          <button
            className="vp-btn vp-play"
            aria-label={state.paused ? 'Tocar' : 'Pausar'}
            title={state.paused ? 'Tocar (espaço)' : 'Pausar (espaço)'}
            onClick={() => onCommand({ type: 'toggle-pause' })}
          >
            {state.paused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button
            className="vp-btn"
            aria-label="Voltar 10 segundos"
            title="Voltar 10 s (←)"
            onClick={() => onCommand({ type: 'seek-by', by: -10 })}
          >
            <Rewind />
          </button>
          <button
            className="vp-btn"
            aria-label="Avançar 10 segundos"
            title="Avançar 10 s (→)"
            onClick={() => onCommand({ type: 'seek-by', by: 10 })}
          >
            <Forward />
          </button>
          {hasNext && (
            <button className="vp-btn" aria-label="Próximo episódio" title={`Próximo: ${next} (Shift+N)`} onClick={onNext}>
              <NextIcon />
            </button>
          )}
          <div className="vp-volume">
            <button
              className="vp-btn"
              aria-label={state.muted ? 'Ligar o som' : 'Tirar o som'}
              title="Som (M)"
              onClick={() => onCommand({ type: 'mute', value: !state.muted })}
            >
              <VolumeIcon level={level} />
            </button>
            <input
              type="range"
              min={0}
              max={MAX_VOLUME}
              step={1}
              value={volume}
              aria-label="Volume"
              style={{ '--fill': `${(volume / MAX_VOLUME) * 100}%` } as CSSProperties}
              onChange={(e) => setVolume(Number(e.target.value))}
            />
          </div>
          <span className="vp-time">
            {formatTime(state.time)} <span>/ {formatTime(state.duration)}</span>
          </span>
          <span className="vp-spacer" />
          {torrent?.ready && state.started && (
            <span className="vp-stats" title="Peers e velocidade do torrent">
              {torrent.numPeers} {torrent.numPeers === 1 ? 'peer' : 'peers'} · {formatBytes(torrent.downloadSpeed)}/s
            </span>
          )}
          {state.bars && onFit && (
            <button className="vp-btn" aria-label={`${FIT_LABEL[fit]}. Trocar`} title={`${FIT_LABEL[fit]}. Trocar (Z)`} onClick={changeFit}>
              <FitIcon fit={fit} />
            </button>
          )}
          {party && onParty && (
            <button
              className={`vp-btn${party.status === 'on' ? ' vp-on' : ''}`}
              aria-label="Assistir com amigos"
              aria-expanded={menu === 'party'}
              title="Assistir com amigos"
              onClick={() => toggleMenu('party')}
            >
              <PartyIcon />
            </button>
          )}
          <button
            className="vp-btn"
            aria-label="Áudio e legendas"
            aria-expanded={menu === 'tracks'}
            title="Áudio, legendas e velocidade"
            onClick={() => toggleMenu('tracks')}
          >
            <TracksIcon />
          </button>
          <button
            className="vp-btn"
            aria-label={win.fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            title="Tela cheia (F)"
            onClick={() => onWindow('fullscreen')}
          >
            <FullIcon on={win.fullscreen} />
          </button>
        </div>
      </footer>
    </div>
  )
}

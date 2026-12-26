import { useCallback, useEffect, useRef, useState } from 'react'
import { desktop } from '../lib/desktop'
import type { MpvStatus } from '../lib/desktop'
import { formatBytes } from '../lib/feed'
import { readFit } from '../lib/fit'
import { streamUrl, torrentInfo } from '../lib/helper'
import type { TorrentFile, TorrentInfo } from '../lib/helper'
import { readPrefs } from '../lib/prefs'
import { resumePosition } from '../lib/resume'
import { DIRECT_START_MS, useStall } from '../lib/useStall'
import type { PickFile } from '../lib/useTorrent'

interface Props {
  title: string
  /** torrent já entregue ao ajudante */
  infoHash?: string
  /** arquivo do torrent que é o episódio (pacotes com a temporada inteira) */
  fileIdx?: number
  /** sem fileIdx: como achar o episódio dentro de um pacote */
  pickFile?: PickFile
  /** vídeo direto por http, sem torrent */
  url?: string
  /** vídeo direto: como o player se apresenta ao servidor do vídeo, e de que página diz que veio */
  ua?: string
  referer?: string
  /** vídeo direto que é uma lista de pedaços sem .m3u8 no nome */
  hls?: boolean
  /** magnet ou .torrent, para abrir no cliente de torrent */
  link?: string
  onStop: () => void
  /** o vídeo não começou (nada baixado por um tempo, ou erro): quem abriu pode tentar outra versão */
  onStall?: (reason?: string) => void
  stallMs?: number
  /** a versão escolhida, mostrada no player */
  detail?: string
  /** aviso mostrado no player (troca automática de versão) */
  notice?: string
  /** título do próximo episódio, para o player oferecer */
  next?: string
  /** o player pediu o próximo episódio */
  onNext?: () => void
}

const POLL_MS = 1000
/** enquanto o torrent ainda não disse que arquivos tem */
const META_POLL_MS = 250
const MAX_FAILURES = 3
const NO_VIDEO = 'Este torrent não tem arquivo de vídeo.'
const SUB_EXT = /\.(srt|ass|ssa|vtt|sub)$/i
export const WINGET_COMMAND = 'winget install shinchiro.mpv'

const baseName = (name: string) =>
  name
    .split('/')
    .pop()!
    .replace(/\.[^.]+$/, '')
    .toLowerCase()

/** O arquivo de vídeo a tocar e as legendas que vêm soltas no torrent. */
export function pickFiles(
  files: TorrentFile[],
  fileIdx?: number,
  pickFile?: PickFile,
): { video: TorrentFile | null; subs: TorrentFile[] } {
  const videos = files.filter((f) => f.isVideo)
  const chosen = videos.find((f) => f.index === fileIdx) ?? (videos.length > 1 ? pickFile?.(videos) : null)
  const video =
    chosen ?? videos.reduce<TorrentFile | null>((best, f) => (!best || f.length > best.length ? f : best), null)
  if (!video) return { video: null, subs: [] }
  const subs = files.filter((f) => SUB_EXT.test(f.name))
  // num pacote com vários episódios, só as legendas com o nome deste
  const mine = videos.length === 1 ? subs : subs.filter((s) => baseName(s.name).startsWith(baseName(video.name)))
  return { video, subs: mine.slice(0, 20) }
}

export default function DesktopPlayer({
  title,
  infoHash,
  fileIdx,
  pickFile,
  url,
  ua,
  referer,
  hls,
  link,
  onStop,
  onStall,
  stallMs,
  detail,
  notice,
  next,
  onNext,
}: Props) {
  const bridge = desktop()!
  // no celular e na TV o player é o do próprio aparelho; no Windows, o mpv
  const tv = bridge.platform === 'tv'
  const playerName = tv || bridge.platform === 'android' ? 'player' : 'mpv'
  const [mpv, setMpv] = useState<MpvStatus | null>(null)
  const [info, setInfo] = useState<TorrentInfo | null>(null)
  const [failures, setFailures] = useState(0)
  const [gone, setGone] = useState(false)
  const [started, setStarted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [launched, setLaunched] = useState(false)
  const [noVideo, setNoVideo] = useState(false)
  const onStopRef = useRef(onStop)
  onStopRef.current = onStop
  const onNextRef = useRef(onNext)
  onNextRef.current = onNext
  const onStallRef = useRef(onStall)
  onStallRef.current = onStall
  const startedRef = useRef(false)
  const gaveUp = useRef(false)

  /** Antes de o vídeo começar, um erro pede outra versão (uma vez só); depois, só aparece. */
  const fail = useCallback((message: string) => {
    if (gaveUp.current) return
    if (startedRef.current || !onStallRef.current) {
      setError(message)
      return
    }
    gaveUp.current = true
    onStallRef.current(message)
  }, [])

  useEffect(() => {
    let alive = true
    void bridge.mpv.status().then((s) => alive && setMpv(s))
    const off = bridge.mpv.onEvent((ev) => {
      if (ev.type === 'started') {
        startedRef.current = true
        setStarted(true)
      } else if (ev.type === 'error') fail(ev.message)
      else if (ev.type === 'closed') onStopRef.current()
      else if (ev.type === 'next') onNextRef.current?.()
    })
    return () => {
      alive = false
      off()
      void bridge.mpv.stop()
    }
  }, [bridge, fail])

  // o ajudante precisa ser consultado enquanto o vídeo está aberto, senão para o torrent sozinho.
  // Até a lista de arquivos chegar, pergunta mais vezes: o vídeo só abre depois dela, e de segundo em
  // segundo a espera à toa era de meio segundo em média. Cada pergunta espera a resposta da anterior.
  useEffect(() => {
    if (!infoHash) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const again = (ms: number) => {
      if (alive) timer = setTimeout(poll, ms)
    }
    const poll = () =>
      void torrentInfo(infoHash).then(
        (data) => {
          if (!alive) return
          setInfo(data)
          setFailures(0)
          again(data.ready ? POLL_MS : META_POLL_MS)
        },
        (err: unknown) => {
          if (!alive) return
          if ((err as { status?: number } | null)?.status === 404) setGone(true)
          else setFailures((n) => n + 1)
          again(POLL_MS)
        },
      )
    poll()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [infoHash])

  const stalled = useCallback(() => {
    if (gaveUp.current) return
    gaveUp.current = true
    onStallRef.current?.()
  }, [])
  // só vale com o mpv pronto: sem ele nada é baixado de propósito
  // o vídeo apareceu no player: daí em diante não troca mais de versão sozinho
  useStall(info, infoHash && mpv?.found && onStall ? stalled : undefined, stallMs, started)

  useEffect(() => {
    if (gone && !startedRef.current) stalled()
  }, [gone, stalled])

  const picked = info?.ready ? pickFiles(info.files, fileIdx, pickFile) : null

  // o player abre já, mostrando peers e carregamento enquanto o torrent prepara o vídeo
  const prepared = useRef(false)
  useEffect(() => {
    if (prepared.current || !mpv?.found) return
    prepared.current = true
    void bridge.mpv.prepare({ title, infoHash, resumeKey: title, detail, notice, next })
  }, [bridge, detail, infoHash, mpv, next, notice, title])

  useEffect(() => {
    if (launched || !mpv?.found) return
    let target: { url: string; subFiles: string[] } | null = null
    if (url) target = { url, subFiles: [] }
    else if (infoHash && picked) {
      if (!picked.video) {
        if (!noVideo) {
          setNoVideo(true)
          if (onStallRef.current) fail(NO_VIDEO)
        }
        return
      }
      target = {
        url: streamUrl(infoHash, picked.video.index),
        subFiles: picked.subs.map((s) => streamUrl(infoHash, s.index)),
      }
    }
    if (!target) return
    setLaunched(true)
    // o mesmo episódio em outra versão continua do mesmo ponto: a chave é o título
    const start = resumePosition(title)
    // com "Preferir dublado", o player começa no áudio em português
    const prefs = readPrefs(localStorage)
    const dub = prefs.ptDub ? { dub: true } : {}
    const sub = prefs.sub ? { sub: prefs.sub } : {}
    // só o player do PC amplia a imagem
    const fit = readFit(localStorage)
    const image = bridge.platform !== 'android' && fit !== 'whole' ? { fit } : {}
    const who = { ...(ua ? { ua } : {}), ...(referer ? { referer } : {}), ...(hls ? { hls } : {}) }
    bridge.mpv.play({ ...target, title, infoHash, resumeKey: title, ...(start ? { start } : {}), ...dub, ...sub, ...image, ...who }).catch((err: unknown) => {
      fail(err instanceof Error ? err.message : `Não consegui abrir o ${playerName}.`)
    })
  }, [bridge, fail, hls, infoHash, launched, mpv, noVideo, picked, playerName, referer, title, ua, url])

  // vídeo direto: o servidor pode aceitar a conexão e não mandar nada, e o mpv fica esperando sem avisar
  // (medido: mais de 45 s parado). Sem imagem depois de um tempo, pede outra versão.
  const canSwitch = !!onStall
  useEffect(() => {
    if (!url || !launched || started || !canSwitch) return
    const timer = setTimeout(stalled, stallMs ?? DIRECT_START_MS)
    return () => clearTimeout(timer)
  }, [canSwitch, launched, stallMs, stalled, started, url])

  const lost = gone || failures >= MAX_FAILURES
  const file = picked?.video ? info?.files.find((f) => f.index === picked.video!.index) : undefined

  let message: string | null = null
  if (mpv === null) message = `Procurando o ${playerName}…`
  else if (gone) message = 'Este torrent foi encerrado. Escolha a versão de novo.'
  else if (lost) message = 'O ajudante parou de responder.'
  else if (noVideo) message = NO_VIDEO
  else if (infoHash && !info?.ready) message = 'Procurando peers…'
  else if (launched) message = started ? 'Tocando no player.' : 'Abrindo o player…'

  return (
    <section className="player desktop-player" aria-label="Player">
      {mpv && !mpv.found ? (
        <div className="mpv-missing" role="alert">
          <p>
            <strong>Não achei o mpv, o player que vem com o ViStream.</strong> Instale o ViStream de novo. Se esta
            mensagem voltar, veja se o antivírus bloqueou o arquivo mpv.exe, ou instale o mpv à parte, abrindo o
            PowerShell e rodando:
          </p>
          <pre>
            <code>{WINGET_COMMAND}</code>
          </pre>
          <div className="mpv-missing-actions">
            <button className="btn btn-small btn-primary" onClick={() => void bridge.mpv.status().then(setMpv)}>
              Tentar de novo
            </button>
            <button className="btn btn-small" onClick={() => void bridge.mpv.choose().then(setMpv)}>
              Escolher o mpv.exe…
            </button>
          </div>
        </div>
      ) : (
        <p className="player-wait" role="status">
          {message}
        </p>
      )}

      {error && (
        <div className="error-box" role="alert">
          <p>{error}</p>
        </div>
      )}

      <div className="torrent-bar">
        <span>
          <strong>{title}</strong>
          {info?.ready && !lost && (
            <>
              {' '}
              · {Math.round((file?.progress ?? info.progress) * 100)}% · {info.numPeers}{' '}
              {info.numPeers === 1 ? 'peer' : 'peers'} · {formatBytes(info.downloadSpeed)}/s
            </>
          )}
        </span>
        {launched && !error && !tv && (
          <button className="btn btn-small" onClick={() => void bridge.mpv.show()}>
            Mostrar o player
          </button>
        )}
        <button
          className="btn btn-small btn-danger"
          onClick={() => {
            void bridge.mpv.stop()
            onStop()
          }}
        >
          Parar
        </button>
      </div>

      <div className="player-foot">
        <span>
          {infoHash
            ? 'Fechar o player também para o download. O torrent envia pedaços para outros peers enquanto baixa.'
            : 'Fechar o player encerra o vídeo.'}
        </span>
        {link && !tv && <a href={link}>Abrir no cliente de torrent ↗</a>}
      </div>
    </section>
  )
}

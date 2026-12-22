import { useEffect, useRef, useState } from 'react'
import { formatBytes } from '../lib/feed'
import { streamUrl, torrentInfo } from '../lib/helper'
import type { TorrentInfo } from '../lib/helper'
import { useStall } from '../lib/useStall'
import type { PickFile } from '../lib/useTorrent'

interface Props {
  infoHash: string
  /** magnet ou link do .torrent, para abrir no cliente quando o navegador não toca o arquivo */
  fallbackLink?: string
  /** arquivo a tocar primeiro (pacotes com a temporada inteira) */
  initialFile?: number
  /** sem initialFile: como achar o episódio dentro de um pacote */
  pickFile?: PickFile
  onStop: () => void
  /** o torrent não baixou nada por um tempo: quem abriu pode tentar outra versão */
  onStall?: () => void
  stallMs?: number
}

const POLL_MS = 1000
const MAX_FAILURES = 3

export default function TorrentPlayer({ infoHash, fallbackLink, initialFile, pickFile, onStop, onStall, stallMs }: Props) {
  const [info, setInfo] = useState<TorrentInfo | null>(null)
  const [failures, setFailures] = useState(0)
  const [chosen, setChosen] = useState<number | null>(initialFile ?? null)
  const [videoError, setVideoError] = useState(false)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    let alive = true
    const poll = () =>
      torrentInfo(infoHash).then(
        (data) => {
          if (!alive) return
          setInfo(data)
          setFailures(0)
        },
        (err: unknown) => {
          if (!alive) return
          // 404: o ajudante está vivo, mas o torrent saiu (inatividade, erro ou outra aba)
          if ((err as { status?: number } | null)?.status === 404) setGone(true)
          else setFailures((n) => n + 1)
        },
      )
    void poll()
    const timer = setInterval(poll, POLL_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [infoHash])

  // Cada vez que o player abre, o endereço do vídeo muda: o navegador não reaproveita (nem fica
  // esperando) uma conexão antiga do mesmo arquivo.
  const session = useRef(`${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`)

  // Tirar o <video> da tela não para o carregamento dele; é preciso descarregar na mão.
  const releaseOnUnmount = (el: HTMLVideoElement | null) => {
    if (!el) return
    return () => {
      // Espera um instante: em desenvolvimento o React solta e recoloca a referência sem tirar o
      // elemento da tela, e aí o vídeo não pode ser descarregado.
      setTimeout(() => {
        if (el.isConnected) return
        try {
          el.pause()
          el.removeAttribute('src')
          el.load()
        } catch {
          // navegador sem suporte: a conexão fecha quando o ajudante remove o torrent
        }
      }, 0)
    }
  }

  const [playing, setPlaying] = useState(false)
  useStall(info, onStall, stallMs, playing)

  const videos = info?.files.filter((f) => f.isVideo) ?? []
  const largest = videos.reduce<(typeof videos)[number] | undefined>(
    (best, f) => (!best || f.length > best.length ? f : best),
    undefined,
  )
  const file = videos.find((f) => f.index === chosen) ?? (videos.length > 1 ? pickFile?.(videos) : null) ?? largest
  const lost = gone || failures >= MAX_FAILURES

  let message: string | null = null
  if (gone) message = 'Este torrent foi encerrado. Clique em Assistir de novo.'
  else if (lost) message = 'O ajudante parou de responder.'
  else if (!info?.ready) message = 'Procurando peers…'
  else if (!file) message = 'Este torrent não tem arquivo de vídeo.'

  const openInClient = fallbackLink && (
    <a href={fallbackLink}>Abrir no cliente de torrent ↗</a>
  )

  return (
    <section className="player torrent-player" aria-label="Player">
      <div className="player-frame">
        {file && !lost ? (
          <video
            key={file.index}
            ref={releaseOnUnmount}
            src={`${streamUrl(infoHash, file.index)}?s=${session.current}`}
            title={file.name}
            controls
            autoPlay
            onPlaying={() => setPlaying(true)}
            onError={() => setVideoError(true)}
          />
        ) : (
          <p className="player-wait" role="status">
            {message}
          </p>
        )}
      </div>

      {videoError && !lost && (
        <div className="error-box" role="alert">
          <p>O navegador não conseguiu tocar este arquivo (formato não suportado).</p>
          {openInClient}
        </div>
      )}

      <div className="torrent-bar">
        <span>
          {info?.name ? <strong>{info.name}</strong> : null}
          {info?.ready && !lost && (
            <>
              {' '}
              {Math.round((file?.progress ?? info.progress) * 100)}% · {info.numPeers}{' '}
              {info.numPeers === 1 ? 'peer' : 'peers'} · {formatBytes(info.downloadSpeed)}/s
            </>
          )}
        </span>
        {videos.length > 1 && file && (
          <label>
            Arquivo{' '}
            <select
              value={file.index}
              onChange={(e) => {
                setChosen(Number(e.target.value))
                setVideoError(false)
              }}
            >
              {videos.map((f) => (
                <option key={f.index} value={f.index}>
                  {f.name.split('/').pop()} ({formatBytes(f.length)})
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn btn-small btn-danger" onClick={onStop}>
          Parar
        </button>
      </div>

      <div className="player-foot">
        <span>O ajudante também envia pedaços do arquivo para outros peers enquanto baixa.</span>
        {!videoError && openInClient}
      </div>
    </section>
  )
}

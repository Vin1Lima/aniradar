import { desktop } from '../lib/desktop'
import type { ActiveTorrent } from '../lib/useTorrent'
import DesktopPlayer from './DesktopPlayer'
import TorrentPlayer from './TorrentPlayer'

interface Props {
  active: ActiveTorrent
  onStop: () => void
  /** a versão não começou a tocar (nada baixado por um tempo, ou erro no player) */
  onStall?: (reason?: string) => void
  /** a versão escolhida, para o player mostrar */
  detail?: string
  /** aviso para mostrar no player (troca automática de versão) */
  notice?: string | null
  /** título do próximo episódio */
  next?: string
  onNext?: () => void
}

/** No app de desktop toca no mpv; no site, no player da página (pelo ajudante). */
export default function Playback({ active, onStop, onStall, detail, notice, next, onNext }: Props) {
  if (desktop()) {
    return (
      <DesktopPlayer
        key={active.seq ?? active.infoHash ?? active.url}
        title={active.title}
        infoHash={active.infoHash}
        fileIdx={active.fileIdx}
        pickFile={active.pickFile}
        url={active.url}
        ua={active.ua}
        referer={active.referer}
        hls={active.hls}
        link={active.link}
        onStop={onStop}
        onStall={onStall}
        detail={detail}
        notice={notice ?? undefined}
        next={next}
        onNext={onNext}
      />
    )
  }
  if (active.infoHash) {
    return (
      <TorrentPlayer
        key={active.seq ?? active.infoHash}
        infoHash={active.infoHash}
        initialFile={active.fileIdx}
        pickFile={active.pickFile}
        fallbackLink={active.link}
        onStop={onStop}
        onStall={onStall && (() => onStall())}
      />
    )
  }
  return (
    <div className="error-box" role="alert">
      <p>Este vídeo só abre no app ViStream para Windows.</p>
    </div>
  )
}

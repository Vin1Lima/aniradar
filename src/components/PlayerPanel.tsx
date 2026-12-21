import type { AutoPlay } from '../lib/useAutoPlay'
import Playback from './Playback'

/** Avisos, a versão escolhida (e por quê) e o player do que está tocando. */
export default function PlayerPanel({ play }: { play: AutoPlay }) {
  const { active, current, session, open, error, notice } = play
  return (
    <>
      {error && (
        <div className="error-box" role="alert">
          <p>{error}</p>
        </div>
      )}

      {notice && (
        <p className="hint episode-notice" role="status">
          {notice}
        </p>
      )}

      <div ref={play.playerRef}>
        {active && (
          <div className="episode-player">
            <div className="episode-player-head">
              <div>
                <p className="episode-player-title">{active.title}</p>
                {current && (
                  <p className="episode-choice">
                    {session!.queue.length > 1 || current.reasons.length > 0 ? 'Escolhida: ' : ''}
                    <span className="chip">{current.version.source}</span> {current.version.title}
                    {current.reasons.length > 0 && <span className="version-why"> — {current.reasons.join(' · ')}</span>}
                  </p>
                )}
              </div>
              {session && (
                <button
                  className="btn btn-small"
                  aria-expanded={open === session.target.key}
                  onClick={() => play.toggle(session.target.key)}
                >
                  {open === session.target.key ? 'Fechar versões' : 'Escolher outra versão'}
                </button>
              )}
            </div>
            {/* recria o player só quando o torrent novo entrou (não quando a versão muda na fila) */}
            <Playback
              active={active}
              onStop={play.stop}
              onStall={session ? play.onStall : undefined}
              detail={current ? `${current.version.source} · ${current.version.title}` : undefined}
              notice={notice}
              next={play.next?.target.title}
              onNext={play.playNext}
            />
          </div>
        )}
      </div>
    </>
  )
}

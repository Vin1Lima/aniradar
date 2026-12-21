import { useState } from 'react'
import type { VideoSource } from '../lib/video'

interface Props {
  sources: VideoSource[]
  autoPlay?: boolean
  onFrameLoad?: () => void
}

export default function VideoPlayer({ sources, autoPlay = false, onFrameLoad }: Props) {
  const [selected, setSelected] = useState(sources[0]?.key)
  const current = sources.find((s) => s.key === selected) ?? sources[0]
  if (!current) return null

  const src = autoPlay
    ? `${current.embedUrl}${current.embedUrl.includes('?') ? '&' : '?'}autoplay=1`
    : current.embedUrl
  const site = current.watchUrl.includes('dailymotion.com') ? 'Dailymotion' : 'YouTube'

  return (
    <div className="player">
      {sources.length > 1 && (
        <div className="tabs" role="tablist">
          {sources.map((s) => (
            <button
              key={s.key}
              role="tab"
              className="tab"
              aria-selected={s.key === current.key}
              onClick={() => setSelected(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="player-frame">
        <iframe
          key={src}
          src={src}
          title={current.label}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={onFrameLoad}
        />
      </div>
      <div className="player-foot">
        <span>Alguns vídeos oficiais são bloqueados no Brasil.</span>
        <a href={current.watchUrl} target="_blank" rel="noopener noreferrer">
          Abrir no {site} ↗
        </a>
      </div>
    </div>
  )
}

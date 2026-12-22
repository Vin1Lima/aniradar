import type { CSSProperties } from 'react'
import { formatTime } from '../lib/playerState'
import { resumeFraction, resumePosition } from '../lib/resume'

/** "✓ Visto" ou a barra do que já foi assistido. */
export default function SeenMark({ seen, resumeKey }: { seen: boolean; resumeKey: string }) {
  if (seen) return <span className="chip episode-seen">✓ Visto</span>
  const part = resumeFraction(resumeKey)
  if (part === undefined) return null
  return (
    <span className="episode-progress" style={{ '--done': `${Math.round(part * 100)}%` } as CSSProperties}>
      <span className="sr-only">Parou em {formatTime(resumePosition(resumeKey) ?? null)}</span>
    </span>
  )
}

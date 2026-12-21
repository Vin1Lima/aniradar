import { useEffect, useRef } from 'react'
import type { VideoSource } from '../lib/video'
import VideoPlayer from './VideoPlayer'

interface Props {
  source: VideoSource
  onClose: () => void
}

export default function TrailerModal({ source, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKey)
      opener?.focus?.()
    }
  }, [onClose])

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-label={source.label}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-body">
        <button ref={closeRef} className="modal-close" aria-label="Fechar" onClick={onClose}>
          ×
        </button>
        {/* o YouTube pega o foco ao começar a tocar; devolvemos ao Fechar para o Esc funcionar */}
        <VideoPlayer sources={[source]} autoPlay onFrameLoad={() => closeRef.current?.focus()} />
      </div>
    </div>
  )
}

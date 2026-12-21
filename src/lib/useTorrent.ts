import { useCallback, useEffect, useRef, useState } from 'react'
import { addTorrent, helperOnline, removeTorrent } from './helper'

export interface ActiveTorrent {
  infoHash: string
  title: string
  /** magnet ou link do .torrent, para abrir no cliente se o navegador não tocar o arquivo */
  link?: string
  /** quem pediu (ex.: o número do episódio) */
  tag?: string
}

/**
 * Um torrent tocando por vez. Parar, trocar de torrent, sair da tela ou fechar a aba
 * manda o ajudante apagar o download na hora.
 */
export function useTorrent() {
  const [active, setActive] = useState<ActiveTorrent | null>(null)
  const activeRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    const stop = () => {
      if (activeRef.current) void removeTorrent(activeRef.current)
      activeRef.current = null
    }
    mountedRef.current = true
    window.addEventListener('pagehide', stop)
    return () => {
      mountedRef.current = false
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])

  const watch = useCallback(
    async (source: { magnet: string } | { url: string }, info: Omit<ActiveTorrent, 'infoHash'>) => {
      if (!(await helperOnline())) {
        throw new Error('O ajudante está desligado. Ligue com "npm run torrent" e tente de novo.')
      }
      const infoHash = await addTorrent(source)
      if (!mountedRef.current) {
        void removeTorrent(infoHash)
        return
      }
      activeRef.current = infoHash
      setActive({ infoHash, ...info })
    },
    [],
  )

  const stop = useCallback(() => {
    if (activeRef.current) void removeTorrent(activeRef.current)
    activeRef.current = null
    setActive(null)
  }, [])

  return { active, watch, stop }
}

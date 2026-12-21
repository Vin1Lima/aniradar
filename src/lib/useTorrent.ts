import { useCallback, useEffect, useRef, useState } from 'react'
import { addTorrent, helperOnline, removeTorrent } from './helper'

export interface ActiveTorrent {
  /** torrent entregue ao ajudante; ausente quando é vídeo direto (url) */
  infoHash?: string
  /** vídeo direto por http (add-ons com debrid); só no app de desktop */
  url?: string
  /** arquivo do torrent que é o episódio */
  fileIdx?: number
  title: string
  /** magnet ou link do .torrent, para abrir no cliente se o navegador não tocar o arquivo */
  link?: string
  /** quem pediu (ex.: o número do episódio) */
  tag?: string
  /** muda a cada vídeo aberto, mesmo que seja o mesmo torrent de novo: recria o player */
  seq?: number
}

let nextSeq = 1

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
    async (
      source: { magnet: string } | { url: string } | { direct: string },
      info: Omit<ActiveTorrent, 'infoHash' | 'url' | 'seq'>,
    ) => {
      if ('direct' in source) {
        if (activeRef.current) void removeTorrent(activeRef.current)
        activeRef.current = null
        setActive({ ...info, url: source.direct, seq: nextSeq++ })
        return
      }
      if (!(await helperOnline())) {
        throw new Error('O ajudante está desligado. Ligue com "npm run torrent" e tente de novo.')
      }
      const infoHash = await addTorrent(source)
      if (!mountedRef.current) {
        void removeTorrent(infoHash)
        return
      }
      activeRef.current = infoHash
      setActive({ infoHash, ...info, seq: nextSeq++ })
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

import { useCallback, useEffect, useRef, useState } from 'react'
import { desktop, isTv } from './desktop'
import { addTorrent, helperOnline, removeTorrent } from './helper'
import type { TorrentFile } from './helper'

/** Acha, entre os vídeos de um pacote, o que é para tocar; null se não souber. */
export type PickFile = (videos: TorrentFile[]) => TorrentFile | null

export interface ActiveTorrent {
  /** torrent entregue ao ajudante; ausente quando é vídeo direto (url) */
  infoHash?: string
  /** vídeo direto por http (add-ons com debrid); só no app de desktop */
  url?: string
  /** arquivo do torrent que é o episódio */
  fileIdx?: number
  /** sem fileIdx: como achar o arquivo dentro de um pacote */
  pickFile?: PickFile
  title: string
  /** magnet ou link do .torrent, para abrir no cliente se o navegador não tocar o arquivo */
  link?: string
  /** quem pediu (ex.: o número do episódio) */
  tag?: string
  /** vídeo direto: como o player se apresenta ao servidor, e de que página diz que veio */
  ua?: string
  referer?: string
  hls?: boolean
  /** muda a cada vídeo aberto, mesmo que seja o mesmo torrent de novo: recria o player */
  seq?: number
}

let nextSeq = 1

/** O ajudante está desligado: não é culpa da versão, trocar não adianta. */
export class HelperOffError extends Error {}

/**
 * Um torrent tocando por vez. Parar, trocar de torrent, sair da tela ou fechar a aba
 * manda o ajudante apagar o download na hora.
 */
export function useTorrent() {
  const [active, setActive] = useState<ActiveTorrent | null>(null)
  const activeRef = useRef<string | null>(null)
  /** cada pedido (tocar, parar, sair da tela) invalida o anterior, que pode ainda estar abrindo */
  const runRef = useRef(0)
  /** pedido que ainda espera o ajudante */
  const waitingRef = useRef(0)

  useEffect(() => {
    const stop = () => {
      if (activeRef.current) void removeTorrent(activeRef.current)
      activeRef.current = null
    }
    window.addEventListener('pagehide', stop)
    return () => {
      runRef.current++
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])

  /** Devolve false se outro pedido (ou parar, ou sair da tela) veio antes de o torrent abrir. */
  const watch = useCallback(
    async (
      source: { magnet: string } | { url: string } | { direct: string },
      info: Omit<ActiveTorrent, 'infoHash' | 'url' | 'seq'>,
    ): Promise<boolean> => {
      const my = ++runRef.current
      if ('direct' in source) {
        if (activeRef.current) void removeTorrent(activeRef.current)
        activeRef.current = null
        setActive({ ...info, url: source.direct, seq: nextSeq++ })
        return true
      }
      waitingRef.current = my
      if (!(await helperOnline())) {
        const why = desktop()?.torrentProblem?.()
        throw new HelperOffError(
          isTv()
            ? `O serviço de torrent da TV não abriu. Feche o ViStream, abra de novo e tente outra vez.${why ? ` (Motivo: ${why})` : ''}`
            : 'O ajudante está desligado. Ligue com "npm run torrent" e tente de novo.',
        )
      }
      if (my !== runRef.current) return false
      const infoHash = await (isTv() ? addTorrent(source, () => my === runRef.current) : addTorrent(source))
      if (infoHash === null) return false
      if (my !== runRef.current) {
        // um pedido mais novo já troca o torrent no ajudante (que só tem um por vez) e pode ser o mesmo
        if (waitingRef.current !== runRef.current && activeRef.current !== infoHash) void removeTorrent(infoHash)
        return false
      }
      activeRef.current = infoHash
      setActive({ infoHash, ...info, seq: nextSeq++ })
      return true
    },
    [],
  )

  const stop = useCallback(() => {
    runRef.current++
    if (activeRef.current) void removeTorrent(activeRef.current)
    activeRef.current = null
    setActive(null)
  }, [])

  /** Desiste do que ainda está abrindo; o que já toca continua. */
  const cancel = useCallback(() => {
    runRef.current++
  }, [])

  return { active, watch, stop, cancel }
}

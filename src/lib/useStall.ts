import { useEffect, useRef } from 'react'
import type { TorrentInfo } from './helper'

/** tempo sem baixar nada, antes de o vídeo começar, para trocar de versão */
export const STALL_MS = 45_000
/** tempo máximo para o vídeo começar, mesmo baixando (o começo do arquivo pode nunca chegar) */
export const STARTUP_MS = 150_000
/** tempo para um vídeo direto (sem torrent) mostrar a primeira imagem */
export const DIRECT_START_MS = 60_000

/**
 * Avisa uma vez quando a versão não consegue começar a tocar, para o app trocar sozinho para a
 * próxima. Isso acontece se:
 * - o download fica `ms` parado (sem metadados, sem peers ou sem velocidade), ou
 * - passam `startupMs` e o vídeo ainda não começou. Um peer pode mandar o meio do arquivo e sair
 *   sem nunca mandar o começo, e o player fica esperando para sempre.
 * Depois que o vídeo começa (`started`), nunca mais avisa: uma queda no meio não troca o episódio.
 */
export function useStall(
  info: TorrentInfo | null,
  onStall: (() => void) | undefined,
  ms = STALL_MS,
  started = false,
  startupMs = STARTUP_MS,
) {
  const cb = useRef(onStall)
  cb.current = onStall
  const lastMove = useRef(0)
  const startedRef = useRef(started)
  startedRef.current = started
  const enabled = !!onStall
  const moving = !!info?.ready && info.downloadSpeed > 0

  useEffect(() => {
    if (moving) lastMove.current = Date.now()
  })

  useEffect(() => {
    if (!enabled) return
    const start = Date.now()
    lastMove.current = start
    let fired = false
    const timer = setInterval(() => {
      if (fired || startedRef.current) return
      const now = Date.now()
      if (now - lastMove.current < ms && now - start < startupMs) return
      fired = true
      cb.current?.()
    }, 500)
    return () => clearInterval(timer)
  }, [enabled, ms, startupMs])
}

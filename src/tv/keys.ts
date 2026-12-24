// As teclas do controle remoto. Quem está por cima (uma janela, o player) atende primeiro.

export type Key =
  | 'up' | 'down' | 'left' | 'right' | 'ok' | 'back'
  | 'play' | 'pause' | 'playpause' | 'stop' | 'rewind' | 'forward' | 'next' | 'prev'

const CODES: Record<number, Key> = {
  37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok',
  10009: 'back',
  // Esc, para testar no PC
  27: 'back',
  10252: 'playpause', 415: 'play', 19: 'pause', 413: 'stop', 412: 'rewind', 417: 'forward', 10233: 'next', 10232: 'prev',
}

/** Teclas que a TV só entrega a quem pede. Setas, OK e Voltar já vêm. */
export const MEDIA_KEYS = [
  'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'MediaTrackNext', 'MediaTrackPrevious',
]
/** "Concluído" e "Cancelar" do teclado da TV */
export const IME_DONE = 65376
export const IME_CANCEL = 65385

export const keyOf = (code: number): Key | null => CODES[code] ?? null

/** true: atendida, ninguém mais recebe */
export type KeyHandler = (key: Key, e: KeyboardEvent) => boolean

export function createKeys() {
  let handlers: KeyHandler[] = []
  const onKey = (e: KeyboardEvent) => {
    const key = keyOf(e.keyCode)
    if (!key) return
    for (const h of handlers.slice().reverse()) {
      if (!h(key, e)) continue
      e.preventDefault()
      e.stopPropagation()
      return
    }
  }
  return {
    listen() {
      window.addEventListener('keydown', onKey, true)
      return () => window.removeEventListener('keydown', onKey, true)
    },
    push(h: KeyHandler) {
      handlers.push(h)
      return () => {
        handlers = handlers.filter((x) => x !== h)
      }
    },
  }
}

export type Keys = ReturnType<typeof createKeys>

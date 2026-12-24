// Liga o serviço de torrent da TV (tv/service). Ele fecha sozinho quando ninguém usa, e é aberto de novo aqui.

export interface TvService {
  /** true quando o serviço responde; abre se preciso. Nunca rejeita. */
  wake(): Promise<boolean>
  /** false depois de a TV recusar abrir: modelos antigos não deixam um app ter serviço */
  supported(): boolean
}

interface Options {
  online: () => Promise<boolean>
  /** null fora da TV */
  launch: (() => Promise<void>) | null
  waitMs?: number
}

const EVERY_MS = 300

export function createService({ online, launch, waitMs = 12_000 }: Options): TvService {
  let pending: Promise<boolean> | null = null
  let refused = false

  async function start(): Promise<boolean> {
    if (await online()) return true
    if (!launch || refused) return false
    try {
      await launch()
    } catch {
      refused = true
      return false
    }
    const until = Date.now() + waitMs
    while (Date.now() < until) {
      if (await online()) return true
      await new Promise((r) => setTimeout(r, EVERY_MS))
    }
    return false
  }

  return {
    wake() {
      if (!pending) {
        pending = start().then(
          (ok) => {
            pending = null
            return ok
          },
          () => {
            pending = null
            return false
          },
        )
      }
      return pending
    },
    supported: () => !refused,
  }
}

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
const REFUSED_MS = 2000

export function createService({ online, launch, waitMs = 12_000 }: Options): TvService {
  let pending: Promise<boolean> | null = null
  let refused = false

  /** respondeu: o que a TV disse antes, ao abrir, não importa mais */
  const found = () => {
    refused = false
    return true
  }

  async function start(): Promise<boolean> {
    if (await online()) return found()
    if (!launch || refused) return false
    let failed = false
    await launch().catch(() => {
      failed = true
    })
    // algumas TVs dizem que deu erro mesmo tendo aberto: a resposta do serviço é que vale
    const until = Date.now() + (failed ? REFUSED_MS : waitMs)
    while (Date.now() < until) {
      if (await online()) return found()
      await new Promise((r) => setTimeout(r, EVERY_MS))
    }
    refused = failed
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

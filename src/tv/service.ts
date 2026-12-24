// Liga o serviço de torrent da TV (tv/service). Ele fecha sozinho quando ninguém usa, e é aberto de novo aqui.

export interface TvService {
  /** true quando o serviço responde; abre se preciso. Nunca rejeita. */
  wake(): Promise<boolean>
  /** false depois de a TV recusar abrir: modelos antigos não deixam um app ter serviço */
  supported(): boolean
  /** por que não abriu da última vez, para a pessoa poder contar; null se abriu */
  problem(): string | null
}

interface Options {
  /** true: respondeu; um texto: respondeu que não conseguiu ligar, e por quê */
  online: () => Promise<boolean | string>
  /** null fora da TV */
  launch: (() => Promise<void>) | null
  waitMs?: number
}

const EVERY_MS = 300
const REFUSED_MS = 2000

export function createService({ online, launch, waitMs = 12_000 }: Options): TvService {
  let pending: Promise<boolean> | null = null
  let refused = false
  let problem: string | null = null

  /** respondeu: o que a TV disse antes, ao abrir, não importa mais */
  const found = () => {
    refused = false
    problem = null
    return true
  }
  const broken = (why: string) => {
    problem = why
    return false
  }

  async function start(): Promise<boolean> {
    if ((await online()) === true) return found()
    if (!launch || refused) return false
    let failed: { name?: string } | null = null
    await launch().catch((err: unknown) => {
      failed = (err as { name?: string } | null) || {}
    })
    // algumas TVs dizem que deu erro mesmo tendo aberto: a resposta do serviço é que vale
    const until = Date.now() + (failed ? REFUSED_MS : waitMs)
    while (Date.now() < until) {
      const answer = await online()
      if (answer === true) return found()
      if (answer) return broken(answer)
      await new Promise((r) => setTimeout(r, EVERY_MS))
    }
    refused = !!failed
    return broken(failed ? `a TV não deixou abrir o serviço (${(failed as { name?: string }).name || 'sem motivo'})` : 'a TV abriu o serviço, mas ele não respondeu')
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
    problem: () => problem,
  }
}

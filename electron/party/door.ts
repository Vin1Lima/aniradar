// A porta da sala: o endereço pode ser achado por qualquer um, então só assiste quem a pessoa que começou deixar.
// Quem está na mesma atividade do Discord tem o mesmo identificador, e uma resposta vale para todos eles.
import { randomInt } from 'node:crypto'

/** Pedidos ao mesmo tempo: mais que isso é alguém enchendo a fila. */
export const MAX_ASKING = 5
/** Sem insistir por este tempo, desistiu. */
const GONE_MS = 20_000

export type Answer = 'in' | 'refused' | 'full' | { wait: number }

interface Asking {
  number: number
  at: number
}

export class Door {
  private accepted = new Set<string>()
  private refused = new Set<string>()
  private waiting = new Map<string, Asking>()

  isIn(group: string): boolean {
    return this.accepted.has(group)
  }

  ask(group: string, now: number): Answer {
    if (this.accepted.has(group)) return 'in'
    if (!/^[\w-]{6,200}$/.test(group) || this.refused.has(group)) return 'refused'
    this.forget(now)
    const mine = this.waiting.get(group)
    if (mine) {
      mine.at = now
      return { wait: mine.number }
    }
    if (this.waiting.size >= MAX_ASKING) return 'full'
    // sorteado aqui: quem pede não escolhe o número, e não tem como imitar o de outra atividade
    const taken = new Set([...this.waiting.values()].map((w) => w.number))
    let number = randomInt(1000, 10_000)
    while (taken.has(number)) number = randomInt(1000, 10_000)
    this.waiting.set(group, { number, at: now })
    return { wait: number }
  }

  asking(now: number): number[] {
    this.forget(now)
    return [...this.waiting.values()].map((w) => w.number)
  }

  answer(number: number, ok: boolean) {
    for (const [group, w] of this.waiting) {
      if (w.number !== number) continue
      this.waiting.delete(group)
      ;(ok ? this.accepted : this.refused).add(group)
    }
  }

  private forget(now: number) {
    for (const [group, w] of this.waiting) if (now - w.at > GONE_MS) this.waiting.delete(group)
  }
}

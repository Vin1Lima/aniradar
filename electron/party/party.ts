// A sala "Assistir com amigos": junta o player, a conversão, o servidor e o túnel.
import type { AddressInfo } from 'node:net'
import { PARTY_OFF } from '../../src/lib/party.ts'
import type { PartyState } from '../../src/lib/party.ts'
import type { PlayerState } from '../../src/lib/playerState.ts'
import type { PlayOptions } from '../mpv.ts'
import { follow, positionAt } from './clock.ts'
import type { Clock } from './clock.ts'
import type { Converter } from './converter.ts'
import type { Source } from './encoder.ts'
import { Door } from './door.ts'
import { segmentsAround } from './playlist.ts'
import { createPartyServer } from './server.ts'
import type { Page, PartyServer } from './server.ts'
import type { Tunnel } from './tunnel.ts'

/** O player de quem começou. */
export interface Host {
  state: PlayerState
  opts: PlayOptions | null
}

export type ConverterLike = Pick<Converter, 'run' | 'failed' | 'start' | 'stop' | 'tick' | 'file' | 'covers'>

interface Deps {
  host: () => Host
  mpvPath: () => Promise<string | null>
  cloudflared: () => string | null
  converter: (mpvPath: string) => Promise<ConverterLike>
  tunnel: (file: string, port: number, onExit: () => void) => Tunnel
  pages: Record<string, Page>
  onState: (s: PartyState) => void
}

const TICK_MS = 500
/** Diferença que só um pulo explica. */
const JUMP_SECS = 2
/** Perto do fim não vale começar outra conversão. */
const END_SECS = 5
/** Tanto tempo sem o vídeo alcançar o player: a conversão não dá conta. */
const SLOW_MS = 20_000
/** Sala esquecida, sem vídeo nenhum: o endereço não fica aberto à toa. */
const EMPTY_MS = 30 * 60_000

/** O que converter: o mesmo vídeo, com o áudio e a legenda que estão no player. */
function sourceOf(opts: PlayOptions, state: PlayerState): Source {
  const chosen = (type: 'audio' | 'sub') => state.tracks.find((t) => t.type === type && t.selected)?.id ?? 'no'
  return {
    url: opts.url,
    aid: chosen('audio'),
    sid: chosen('sub'),
    subFiles: opts.subFiles,
    subDelay: state.subDelay,
    sub: opts.sub,
    userAgent: opts.userAgent,
    referer: opts.referer,
  }
}

interface Room {
  mpvPath: string
  conv: ConverterLike
  http: PartyServer
  tunnel: Tunnel
}

export class Party {
  readonly deps: Deps
  private state: PartyState = PARTY_OFF
  /** muda ao encerrar: o que ainda estava abrindo percebe e desiste */
  private turn = 0
  private room: Room | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private clock: Clock | null = null
  /** o que está sendo convertido, e o que o player mostrava na última volta */
  private converting = ''
  private seen = ''
  private jumped = false
  private okAt = 0
  private usedAt = 0
  private published = ''
  /** quem pode assistir; outra a cada sala */
  private door = new Door()

  constructor(deps: Deps) {
    this.deps = deps
  }

  get current(): PartyState {
    return this.state
  }

  private set(next: PartyState) {
    if (JSON.stringify(next) === JSON.stringify(this.state)) return
    this.state = next
    this.deps.onState(next)
  }

  private fail(message: string) {
    this.close()
    this.set({ ...PARTY_OFF, status: 'error', message })
  }

  async start(): Promise<void> {
    if (this.state.status === 'starting' || this.state.status === 'on') return
    const my = ++this.turn
    this.set({ ...PARTY_OFF, status: 'starting' })
    const { deps } = this
    let http: PartyServer | null = null
    let tunnel: Tunnel | null = null
    let conv: ConverterLike | null = null
    const undo = () => {
      tunnel?.close()
      http?.close()
      conv?.stop()
    }
    try {
      const file = deps.cloudflared()
      if (!file) throw new Error('Não achei o cloudflared, que vem com o ViStream e leva o vídeo do seu PC até os seus amigos. Instale o ViStream de novo; se continuar, veja se o antivírus bloqueou esse arquivo.')
      const mpvPath = await deps.mpvPath()
      if (!mpvPath) throw new Error('Não achei o mpv, que vem com o ViStream e prepara o vídeo. Instale o ViStream de novo; se continuar, veja se o antivírus bloqueou esse arquivo.')
      const ready = await deps.converter(mpvPath)
      conv = ready
      if (my !== this.turn) return undo()
      const srv = createPartyServer({ door: (this.door = new Door()), pages: deps.pages, snapshot: () => this.snapshot(), file: (run, name) => ready.file(run, name) })
      http = srv
      await new Promise<void>((resolve, reject) => {
        srv.server.once('error', reject)
        srv.server.listen(0, '127.0.0.1', resolve)
      })
      if (my !== this.turn) return undo()
      tunnel = deps.tunnel(file, (srv.server.address() as AddressInfo).port, () => {
        if (my === this.turn) this.fail('O endereço da sala caiu. Abra a sala de novo para receber outro.')
      })
      const address = await tunnel.address
      if (my !== this.turn) return undo()
      this.room = { mpvPath, conv: ready, http: srv, tunnel }
      // depois do #, a chave não vai nos pedidos ao servidor nem fica no registro de ninguém pelo caminho
      this.set({ status: 'on', address, link: `https://${address}/#${this.door.key}`, viewers: 0, video: 'none' })
      this.usedAt = Date.now()
      this.timer = setInterval(() => this.tick(), TICK_MS)
    } catch (err) {
      undo()
      if (my === this.turn) this.fail((err as Error).message)
    }
  }

  /** A janela do app avisou (ou não conseguiu avisar) a atividade do endereço de agora. */
  setFixed(fixed: boolean) {
    if (this.state.status === 'on') this.set({ ...this.state, fixed })
  }

  /** Quem começou respondeu ao pedido da atividade com este número. */
  answer(number: number, ok: boolean) {
    if (this.state.status !== 'on') return
    this.door.answer(number, ok)
    this.set({ ...this.state, asking: this.asking(Date.now()) })
  }

  private asking(now: number) {
    const list = this.door.asking(now)
    return list.length ? list : undefined
  }

  stop() {
    this.close()
    this.set(PARTY_OFF)
  }

  private close() {
    this.turn++
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.room?.tunnel.close()
    this.room?.http.close()
    this.room?.conv.stop()
    this.room = null
    this.clock = null
    this.converting = this.seen = this.published = ''
    this.jumped = false
  }

  private tick() {
    const { room } = this
    if (!room) return
    const now = Date.now()
    const { state, opts } = this.deps.host()
    const moved = !!this.clock && Math.abs(positionAt(this.clock, now) - state.time) > JUMP_SECS
    this.clock = follow(this.clock, state, now)
    if (moved) this.jumped = true
    if (opts) this.usedAt = now
    else if (now - this.usedAt > EMPTY_MS) return this.stop()
    if (!opts) {
      if (this.converting) room.conv.stop()
      this.converting = this.seen = ''
    } else if (state.started && !state.seeking) {
      const source = sourceOf(opts, state)
      const key = JSON.stringify(source)
      // enquanto a pessoa ainda está pulando ou escolhendo, espera: cada mudança começaria uma conversão
      if (!moved && key === this.seen) this.keepUp(room, source, key, state, now)
      this.seen = key
    }
    if (this.converting) void room.conv.tick(state.time)
    this.publish(room, now)
  }

  /** Começa outra conversão quando a atual não serve para onde o player está. */
  private keepUp({ conv, mpvPath }: Room, source: Source, key: string, { time, duration }: PlayerState, now: number) {
    const { run } = conv
    const jumped = this.jumped
    this.jumped = false
    if (key === this.converting) {
      if (conv.covers(time)) return
      const behind = !!run && time < (run.segments[0]?.from ?? run.start)
      // filme andando mais que a conversão não é motivo: recomeçar só atrasaria mais
      if (!jumped && !behind && !run?.done) return
      if (duration !== null && duration - time < END_SECS) return
    }
    this.converting = key
    this.okAt = now
    void conv.start(mpvPath, source, time)
  }

  private video({ conv }: Room, now: number): PartyState['video'] {
    const { opts, state } = this.deps.host()
    if (!opts) return 'none'
    if (!this.converting || !this.sameVideo()) return 'preparing'
    if (conv.failed) return 'failed'
    const { run } = conv
    const first = run?.segments[0]
    const last = run?.segments.at(-1)
    if (run && first && last && state.time >= first.from - 0.5 && (run.done || last.to >= state.time + 2)) {
      this.okAt = now
      return 'ready'
    }
    return now - this.okAt > SLOW_MS ? 'slow' : 'preparing'
  }

  /** Entre um episódio e outro a conversão ainda é a do anterior. */
  private sameVideo(): boolean {
    const url = this.deps.host().opts?.url
    return !!url && !!this.converting && (JSON.parse(this.converting) as Source).url === url
  }

  /** O que a página da Atividade recebe. */
  snapshot() {
    const { state, opts } = this.deps.host()
    const run = this.sameVideo() ? this.room?.conv.run : null
    const clock = this.clock ?? follow(null, state, Date.now())
    return {
      title: opts?.title ?? null,
      duration: state.duration,
      ...clock,
      run: run ? { id: run.id, start: run.start, segments: segmentsAround(run.segments, positionAt(clock, Date.now())) } : null,
      failed: !!this.room?.conv.failed,
    }
  }

  private publish(room: Room, now: number) {
    const text = JSON.stringify(this.snapshot())
    if (text !== this.published) {
      this.published = text
      room.http.changed()
    }
    this.set({ ...this.state, viewers: room.http.viewers(now), video: this.video(room, now), asking: this.asking(now) })
  }
}

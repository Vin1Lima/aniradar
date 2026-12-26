// Converte o vídeo que está no player, um pouco à frente de quem assiste, em pedaços numa pasta temporária.
import { spawn as nodeSpawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdir, readFile, rm } from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { converterArgs, PLAYLIST } from './encoder.ts'
import type { Encoder, Source } from './encoder.ts'
import { covers, parsePlaylist } from './playlist.ts'
import type { Progress } from './playlist.ts'

/** Uma conversão contínua. Pular para longe ou trocar de faixa começa outra. */
export interface Run extends Progress {
  id: number
}

/** Para de converter com esta folga, e volta quando ela cai: não gasta disco nem placa à toa. */
const ENOUGH_SECS = 90
const RESUME_SECS = 60
/** Voltar um pouco no filme não precisa converter de novo. */
const KEEP_SECS = 300

interface Options {
  dir: string
  /** da melhor para a última saída */
  encoders: Encoder[]
  spawn?: (file: string, args: string[], cwd: string) => ChildProcess
  send?: (pipe: string, command: unknown[]) => void
}

const spawnQuiet = (file: string, args: string[], cwd: string) => nodeSpawn(file, args, { cwd, stdio: 'ignore', windowsHide: true })

/** Um pedido só, pelo canal do mpv: espera a resposta para fechar, senão ele pode nem ler. */
function sendToPipe(pipe: string, command: unknown[]) {
  const socket = net.connect(pipe)
  socket.setTimeout(3000, () => socket.destroy())
  socket.on('error', () => socket.destroy())
  socket.on('connect', () => socket.write(JSON.stringify({ command }) + '\n'))
  let reply = ''
  socket.on('data', (chunk) => {
    reply += chunk.toString()
    if (reply.includes('"error"')) socket.destroy()
  })
}

interface Job {
  mpvPath: string
  source: Source
  run: Run
  dir: string
  pipe: string
  proc: ChildProcess | null
  paused: boolean
  /** até onde os pedaços já foram apagados */
  dropped: number
}

export class Converter {
  /** a última conversão não conseguiu nem começar */
  failed = false
  private job: Job | null = null
  private pos = 0
  private usable: Encoder[]
  private url = ''
  // os endereços dos pedaços ficam guardados no navegador de quem assiste: não podem se repetir
  private nextId = Date.now()
  private readonly options: Required<Options>

  constructor(options: Options) {
    this.options = { spawn: spawnQuiet, send: sendToPipe, ...options }
    this.usable = options.encoders
  }

  get run(): Run | null {
    return this.job?.run ?? null
  }

  covers(t: number): boolean {
    return !!this.run && covers(this.run, t)
  }

  /** Caminho de um pedaço do trecho atual; null para qualquer outra coisa. */
  file(run: number, name: string): string | null {
    if (!this.job || run !== this.job.run.id || !/^(init\.mp4|lista\d+\.m4s)$/.test(name)) return null
    return path.join(this.job.dir, name)
  }

  async start(mpvPath: string, source: Source, at: number): Promise<void> {
    this.stop()
    // a saída que falhou num vídeo pode servir para outro (o problema podia ser o vídeo)
    if (source.url !== this.url) this.usable = this.options.encoders
    this.url = source.url
    this.failed = false
    this.pos = at
    const id = this.nextId++
    const job: Job = {
      mpvPath,
      source,
      run: { id, start: at, segments: [], done: false },
      dir: path.join(this.options.dir, String(id)),
      pipe: `\\\\.\\pipe\\vistream-sala-${process.pid}-${id}`,
      proc: null,
      paused: false,
      dropped: -Infinity,
    }
    this.job = job
    await mkdir(job.dir, { recursive: true })
    if (this.job !== job) {
      this.discard(job)
      return
    }
    const args = converterArgs({ ...source, start: at }, this.usable[0], job.pipe)
    job.proc = this.options.spawn(mpvPath, args, job.dir)
    let ended = false
    const end = () => {
      if (ended) return
      ended = true
      if (this.job === job) void this.ended(job)
    }
    job.proc.on('error', end)
    job.proc.on('exit', end)
  }

  /** O mpv fechou sozinho: chegou ao fim, não conseguiu usar a placa ou caiu. */
  private async ended(job: Job) {
    await this.read(job)
    if (this.job !== job || job.run.done) return
    if (job.run.segments.length > 0) return this.start(job.mpvPath, job.source, this.pos)
    if (this.usable.length > 1) {
      this.usable = this.usable.slice(1)
      return this.start(job.mpvPath, job.source, job.run.start)
    }
    this.failed = true
  }

  private async read(job: Job) {
    const text = await readFile(path.join(job.dir, PLAYLIST), 'utf8').catch(() => '')
    if (!text || this.job !== job) return
    const { segments, done } = parsePlaylist(text, job.run.start)
    const old = segments.filter((s) => s.to <= Math.max(job.dropped, this.pos - KEEP_SECS))
    for (const s of old) if (s.to > job.dropped) void rm(path.join(job.dir, `lista${s.n}.m4s`), { force: true }).catch(() => {})
    job.dropped = old.at(-1)?.to ?? job.dropped
    job.run = { ...job.run, segments: segments.slice(old.length), done }
  }

  /** [pos]: o segundo do filme em que quem assiste está. */
  async tick(pos: number): Promise<void> {
    this.pos = pos
    const { job } = this
    if (!job) return
    await this.read(job)
    if (this.job !== job || job.run.done) return
    const ahead = (job.run.segments.at(-1)?.to ?? job.run.start) - pos
    const pause = job.paused ? ahead > RESUME_SECS : ahead > ENOUGH_SECS
    if (pause === job.paused) return
    job.paused = pause
    this.options.send(job.pipe, ['set_property', 'pause', pause])
  }

  stop() {
    const { job } = this
    this.job = null
    if (!job) return
    const { proc } = job
    // enquanto o mpv está aberto o Windows não deixa apagar a pasta
    proc?.once('exit', () => this.discard(job))
    if (!proc || proc.exitCode !== null) this.discard(job)
    else proc.kill()
  }

  private discard(job: Job) {
    void rm(job.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
  }
}

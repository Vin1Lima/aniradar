// Toca o vídeo no mpv, desenhado dentro da janela do player do ViStream (--wid), e conversa
// com ele pelo canal JSON (input-ipc-server): a tela recebe o estado e manda os comandos.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { cleanFit, hasBars, panscan } from '../src/lib/fit.ts'
import type { Fit } from '../src/lib/fit.ts'
import { applyProperty, INITIAL_STATE, markStarted, mpvCommand, OBSERVED } from '../src/lib/playerState.ts'
import type { MpvTrack, PlayerCommand, PlayerState } from '../src/lib/playerState.ts'
import { cleanSubStyle, mpvSubProps } from '../src/lib/subStyle.ts'
import type { SubStyle } from '../src/lib/subStyle.ts'

export { parseTracks } from '../src/lib/playerState.ts'

export type MpvEvent =
  | { type: 'state'; state: PlayerState }
  /** o vídeo apareceu: o torrent entregou o bastante para tocar */
  | { type: 'started' }
  | { type: 'closed' }
  | { type: 'error'; message: string }

export interface PlayOptions {
  url: string
  title: string
  subFiles?: string[]
  /** como o mpv se apresenta ao servidor do vídeo: os do Blogger só atendem quem pediu o endereço */
  userAgent?: string
  /** de que página o mpv diz que veio: alguns servidores só entregam o vídeo assim */
  referer?: string
  /** janela onde o mpv desenha o vídeo (a do player) */
  wid?: string
  /** segundo onde começar (continuar de onde parou) */
  start?: number
  /** onde o mpv grava o log da última sessão (para investigar problemas) */
  logFile?: string
  /** "Preferir dublado": começa no áudio em português */
  dub?: boolean
  /** aparência da legenda; ausente ou {}: a do mpv */
  sub?: SubStyle
  /** quanto da tela a imagem ocupa */
  fit?: Fit
  /** como a pessoa deixou no vídeo anterior */
  sound?: Pick<PlayerState, 'volume' | 'muted' | 'speed'>
  /** reabrindo depois de travar: as faixas e a pausa como estavam */
  resume?: { aid: number | 'no'; sid: number | 'no'; subDelay: number; paused: boolean }
}

/** Idiomas de legenda preferidos quando o arquivo traz várias. */
const SUB_LANGS = 'pt-BR,pob,ptbr,pt,por,en,eng'
/** Áudio em português, quando a pessoa prefere dublado. */
const DUB_LANGS = 'pt-BR,pob,ptbr,pt,por'

/** Quanto o mpv guarda à frente: torrent oscila, então um buffer folgado evita travadas. */
const STREAM_ARGS = [
  '--cache=yes',
  '--demuxer-max-bytes=512MiB',
  '--demuxer-max-back-bytes=128MiB',
  // ao travar por falta de dados, só volta a tocar com alguns segundos guardados (menos solavancos)
  '--cache-pause-wait=3',
  '--force-seekable=yes',
  // o torrent pode levar um tempo para achar peers e entregar os primeiros pedaços
  '--network-timeout=120',
  '--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=10',
]

/** Só o que mudou do normal. */
function soundArgs(s: PlayOptions['sound']): string[] {
  if (!s) return []
  return [
    ...(s.volume !== INITIAL_STATE.volume ? [`--volume=${s.volume}`] : []),
    ...(s.muted ? ['--mute=yes'] : []),
    ...(s.speed !== INITIAL_STATE.speed ? [`--speed=${s.speed}`] : []),
  ]
}

/** O tamanho da janela e a proporção do vídeo: só para calcular a imagem, a tela não precisa deles. */
const VIEW = ['osd-dimensions', 'video-out-params/aspect']

export function mpvArgs(opts: PlayOptions, pipe: string): string[] {
  const embedded = opts.wid
    ? [
        `--wid=${opts.wid}`,
        // mouse e teclado ficam com a tela do ViStream, que desenha os controles
        '--input-cursor-passthrough=yes',
        '--no-input-default-bindings',
        '--input-vo-keyboard=no',
        '--no-osc',
        '--osd-level=0',
        '--keep-open=yes',
      ]
    : [`--title=${opts.title} — ViStream`, '--keep-open=no']
  const start = opts.start && opts.start > 0 ? [`--start=${Math.floor(opts.start)}`] : []
  return [
    `--input-ipc-server=${pipe}`,
    `--force-media-title=${opts.title}`,
    ...embedded,
    '--force-window=immediate',
    '--hwdec=auto-safe',
    ...STREAM_ARGS,
    // o endereço vem de add-ons: o mpv abre o vídeo direto, sem passar pelo yt-dlp do computador
    '--ytdl=no',
    // ver spawnMpv
    '--terminal=no',
    `--slang=${SUB_LANGS}`,
    '--sub-auto=no',
    // a legenda se decide ao ver as faixas (dubSubtitle): opção de linha de comando não sabe o áudio
    ...(opts.dub ? [`--alang=${DUB_LANGS}`] : []),
    ...start,
    ...soundArgs(opts.sound),
    ...(opts.resume
      ? [
          `--aid=${opts.resume.aid}`,
          `--sid=${opts.resume.sid}`,
          `--sub-delay=${opts.resume.subDelay}`,
          ...(opts.resume.paused ? ['--pause=yes'] : []),
        ]
      : []),
    ...(opts.userAgent ? [`--user-agent=${opts.userAgent}`] : []),
    ...(opts.referer ? [`--referrer=${opts.referer}`] : []),
    ...(opts.logFile ? [`--log-file=${opts.logFile}`] : []),
    ...(opts.subFiles ?? []).map((s) => `--sub-file=${s}`),
    '--',
    opts.url,
  ]
}

export interface FindDeps {
  env: Record<string, string | undefined>
  exists: (file: string) => boolean
  listDir: (dir: string) => string[]
  /** caminho escolhido pelo usuário e salvo nas configurações */
  saved?: string | null
  /** o que veio com o ViStream */
  bundled?: string
}

/** Procura o mpv.exe: escolhido pelo usuário, variável ANIRADAR_MPV, o que veio com o ViStream, PATH, winget, scoop e Arquivos de Programas. */
export function findMpv({ env, exists, listDir, saved, bundled }: FindDeps): string | null {
  const win = path.win32
  const candidates: string[] = []
  if (saved) candidates.push(saved)
  if (env.ANIRADAR_MPV) candidates.push(env.ANIRADAR_MPV)
  if (bundled) candidates.push(bundled)
  for (const dir of (env.PATH ?? env.Path ?? '').split(';').filter(Boolean)) {
    candidates.push(win.join(dir, 'mpv.exe'))
  }
  const local = env.LOCALAPPDATA
  if (local) {
    candidates.push(win.join(local, 'Microsoft', 'WinGet', 'Links', 'mpv.exe'))
    const packages = win.join(local, 'Microsoft', 'WinGet', 'Packages')
    let names: string[] = []
    try {
      names = listDir(packages)
    } catch {
      names = []
    }
    for (const name of names.filter((n) => /^shinchiro\.mpv/i.test(n))) {
      candidates.push(win.join(packages, name, 'mpv.exe'))
    }
  }
  if (env.USERPROFILE) candidates.push(win.join(env.USERPROFILE, 'scoop', 'apps', 'mpv', 'current', 'mpv.exe'))
  for (const base of [env.ProgramFiles, env['ProgramFiles(x86)']]) {
    // "MPV Player" é a pasta do instalador que o winget (shinchiro.mpv) usa
    if (base) candidates.push(win.join(base, 'mpv', 'mpv.exe'), win.join(base, 'MPV Player', 'mpv.exe'))
  }
  return candidates.find((c) => exists(c)) ?? null
}

type Spawn = (file: string, args: string[]) => ChildProcess
type Connect = (pipe: string) => net.Socket

const isPortuguese = (lang?: string) => ['pt', 'por', 'pob', 'ptbr'].includes((lang ?? '').toLowerCase().split(/[-_]/)[0])

/**
 * "Preferir dublado": se o áudio tocando é português, só a legenda forçada em português (placas)
 * fica; senão nenhuma. null: áudio em outra língua (a legenda fica como o mpv escolheu) ou ainda
 * sem áudio escolhido.
 */
export function dubSubtitle(tracks: MpvTrack[]): number | 'no' | null {
  const audio = tracks.find((t) => t.type === 'audio' && t.selected)
  if (!audio || !isPortuguese(audio.lang)) return null
  return tracks.find((t) => t.type === 'sub' && t.forced && isPortuguese(t.lang))?.id ?? 'no'
}

/** De quanto em quanto tempo o estado vai para a tela (o tempo muda muitas vezes por segundo). */
export const STATE_INTERVAL_MS = 150

/** De quanto em quanto tempo confere se o mpv ainda responde, depois que o vídeo começou. */
export const CHECK_MS = 5000
/** Tantas conferências seguidas sem nenhuma resposta: ele travou. */
const MAX_UNANSWERED = 3
/** Travou (ou fechou sozinho) de novo antes deste tempo: reabrir não resolve. */
const RECOVER_AGAIN_MS = 60_000

/**
 * O mpv escreve o tempo todo na saída de texto. Ligada ao app sem ninguém ler, ela enche em uns 5 minutos
 * e o mpv inteiro para na linha seguinte. O que interessa já vai para o --log-file.
 */
export const spawnMpv: Spawn = (file, args) => spawn(file, args, { stdio: 'ignore' })

/** Um mpv por vez. Fechar a janela do próprio mpv avisa o app ('closed'); dentro do player do app, ver o "exit". */
export class MpvController {
  private proc: ChildProcess | null = null
  private socket: net.Socket | null = null
  private run = 0
  private state: PlayerState = INITIAL_STATE
  private started = false
  /** o erro já foi avisado: o mpv fechando depois dele não é a pessoa fechando o player */
  private failed = false
  /** "Preferir dublado" neste vídeo, e se a legenda já foi decidida */
  private dub = false
  private subsDecided = false
  private timer: ReturnType<typeof setTimeout> | null = null
  /** vigia do mpv travado: pedidos sem resposta, e quando ele foi reaberto pela última vez */
  private watch: ReturnType<typeof setInterval> | null = null
  private unanswered = 0
  private recoveredAt = -Infinity
  /** largura ÷ altura da janela e do vídeo, e o que já foi pedido ao mpv */
  private screen: number | null = null
  private video: number | null = null
  private panscan = 0
  private opened: { mpvPath: string; opts: PlayOptions } | null = null
  private readonly send: (ev: MpvEvent) => void
  private readonly spawnFn: Spawn
  private readonly connectFn: Connect

  constructor(send: (ev: MpvEvent) => void, spawnFn: Spawn = spawnMpv, connectFn: Connect = (p) => net.connect(p)) {
    this.send = send
    this.spawnFn = spawnFn
    this.connectFn = connectFn
  }

  play(mpvPath: string, opts: PlayOptions) {
    this.recoveredAt = -Infinity
    this.open(mpvPath, opts)
  }

  private open(mpvPath: string, opts: PlayOptions) {
    this.stop()
    this.opened = { mpvPath, opts }
    const my = ++this.run
    const { volume, muted, speed } = this.state
    const sound = { volume, muted, speed }
    this.started = false
    this.failed = false
    this.dub = opts.dub === true
    this.screen = this.video = null
    this.panscan = 0
    this.subsDecided = !!opts.resume
    const pipe = `\\\\.\\pipe\\aniradar-mpv-${process.pid}-${my}`
    let proc: ChildProcess
    try {
      proc = this.spawnFn(mpvPath, mpvArgs({ ...opts, sound }, pipe))
    } catch (err) {
      this.fail(`Não consegui abrir o mpv: ${(err as Error).message}`)
      return
    }
    this.proc = proc
    proc.on('error', (err) => {
      if (my === this.run) this.fail(`Não consegui abrir o mpv: ${err.message}`)
    })
    proc.on('exit', () => {
      if (my !== this.run) return
      this.proc = null
      this.unwatch()
      this.socket?.destroy()
      this.socket = null
      this.flush()
      if (this.failed) return
      // numa janela do próprio mpv, é a pessoa fechando o player
      if (!opts.wid) this.send({ type: 'closed' })
      // dentro do player do app (wid) a pessoa não fecha o mpv, e o stop() nem chega aqui: se ele sumiu, foi problema
      else if (!this.started) this.fail('O mpv fechou antes de o vídeo começar.')
      else this.recover('O player fechou sozinho duas vezes seguidas. Feche e tente outra versão.')
    })
    this.connect(pipe, my, Date.now())
  }

  /** O mpv cria o canal logo depois de abrir: tenta por alguns segundos. */
  private connect(pipe: string, my: number, startedAt: number) {
    if (my !== this.run || !this.proc) return
    const socket = this.connectFn(pipe)
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('connect', () => {
      if (my !== this.run) {
        socket.destroy()
        return
      }
      this.socket = socket
      ;[...OBSERVED, ...VIEW].forEach((name, i) => this.write(['observe_property', i + 1, name]))
      const sub = this.opened?.opts.sub
      if (sub && Object.keys(sub).length) this.styleSubs(sub)
    })
    socket.on('data', (chunk: string) => {
      buffer += chunk
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim()
        buffer = buffer.slice(nl + 1)
        if (line && my === this.run) {
          this.unanswered = 0
          this.receive(line)
        }
      }
    })
    socket.on('error', () => {
      socket.destroy()
      if (this.socket === socket) this.socket = null
      if (my === this.run && this.proc && Date.now() - startedAt < 10_000) {
        setTimeout(() => this.connect(pipe, my, startedAt), 200)
      }
    })
  }

  private receive(line: string) {
    let msg: { event?: string; name?: string; data?: unknown; reason?: string; file_error?: string }
    try {
      msg = JSON.parse(line)
    } catch {
      return // linha que não é JSON
    }
    if (msg.event === 'property-change' && msg.name && VIEW.includes(msg.name)) {
      this.look(msg.name, msg.data)
    } else if (msg.event === 'property-change' && msg.name) {
      this.state = applyProperty(this.state, msg.name, msg.data)
      if (msg.name === 'track-list') this.decideSubtitles()
      // o vídeo pode abrir antes de o canal ligar, e aí o playback-restart já passou: "seeking" falso diz o mesmo
      if (msg.name === 'seeking' && msg.data === false) this.markStarted()
      this.schedule()
    } else if (msg.event === 'playback-restart') {
      // o primeiro quadro saiu (também depois de cada pulo): o vídeo está tocando
      this.markStarted()
      this.schedule()
    } else if (msg.event === 'end-file' && msg.reason === 'error') {
      const why = msg.file_error ? ` (${msg.file_error})` : ''
      this.fail(`O mpv não conseguiu abrir este vídeo${why}.`)
    }
  }

  private look(name: string, data: unknown) {
    if (name === 'osd-dimensions') {
      const { w, h } = (data ?? {}) as { w?: number; h?: number }
      this.screen = w && h ? w / h : null
    } else this.video = typeof data === 'number' && data > 0 ? data : null
    const bars = !!this.screen && !!this.video && hasBars(this.screen, this.video)
    if (bars !== !!this.state.bars) {
      this.state = { ...this.state, bars }
      this.schedule()
    }
    this.fitVideo()
  }

  /** Amplia (ou não) a imagem, conforme a escolha, a janela e o vídeo de agora. */
  private fitVideo() {
    if (!this.screen || !this.video) return
    const value = panscan(this.opened?.opts.fit ?? 'whole', this.screen, this.video)
    if (value === this.panscan) return
    this.write(['set_property', 'panscan', value])
    // com a borda cortada, a fala das legendas ASS iria junto: passa a contar da borda da tela
    if (value > 0 !== this.panscan > 0) this.write(['set_property', 'sub-ass-force-margins', value > 0])
    this.panscan = value
  }

  private markStarted() {
    this.state = markStarted(this.state)
    if (this.started) return
    this.started = true
    this.watchMpv()
    this.send({ type: 'started' })
  }

  /**
   * Pergunta algo ao mpv de tempos em tempos. Pausado ou esperando dados ele responde; travado, não, e
   * nada mais avisaria: o processo continua aberto e a tela ficaria parada em "tocando".
   */
  private watchMpv() {
    this.unwatch()
    this.watch = setInterval(() => {
      if (this.unanswered >= MAX_UNANSWERED) {
        return this.recover('O player parou de responder duas vezes seguidas. Feche e tente outra versão.')
      }
      this.unanswered++
      this.write(['get_property', 'pid'], 1)
    }, CHECK_MS)
  }

  private unwatch() {
    if (this.watch) clearInterval(this.watch)
    this.watch = null
    this.unanswered = 0
  }

  /**
   * O mpv travou ou fechou sozinho (driver de vídeo, falha dele) no meio do vídeo: reabre no mesmo ponto.
   * Se acontecer de novo logo depois, reabrir não resolve: avisa com [again].
   */
  private recover(again: string) {
    if (!this.opened) return
    if (Date.now() - this.recoveredAt < RECOVER_AGAIN_MS) {
      this.unwatch()
      this.fail(again)
      this.proc?.kill()
      return
    }
    this.recoveredAt = Date.now()
    this.reopen()
  }

  /**
   * Encerra o mpv e abre o mesmo vídeo de novo, no ponto e com as faixas em que estava.
   * [unpause]: o fim do arquivo deixa o mpv pausado, e quem pede para tentar de novo quer ver tocando.
   */
  private reopen(unpause = false) {
    const { proc, opened, state } = this
    if (!opened) return
    const chosen = (type: 'audio' | 'sub') => state.tracks.find((t) => t.type === type && t.selected)?.id ?? 'no'
    const resume: PlayOptions['resume'] =
      state.tracks.length > 0
        ? { aid: chosen('audio'), sid: chosen('sub'), subDelay: state.subDelay, paused: state.paused }
        : opened.opts.resume
    // travado ele não atende o "quit": encerra já, para não ficarem dois desenhando na mesma janela
    proc?.kill()
    this.open(opened.mpvPath, {
      ...opened.opts,
      start: state.time,
      ...(resume && { resume: unpause ? { ...resume, paused: false } : resume }),
    })
    this.state = { ...this.state, time: state.time, duration: state.duration }
    this.flush()
  }

  private fail(message: string) {
    this.failed = true
    this.send({ type: 'error', message })
  }

  /** Uma vez por vídeo, quando o áudio já foi escolhido: depois quem manda é a pessoa. */
  private decideSubtitles() {
    if (!this.dub || this.subsDecided || !this.state.tracks.some((t) => t.type === 'audio' && t.selected)) return
    this.subsDecided = true
    const sid = dubSubtitle(this.state.tracks)
    if (sid !== null) this.write(['set_property', 'sid', sid])
  }

  private schedule() {
    if (this.timer) return
    this.timer = setTimeout(() => this.flush(), STATE_INTERVAL_MS)
  }

  private flush() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.send({ type: 'state', state: this.state })
  }

  private write(command: unknown[], request_id?: number) {
    this.socket?.write(JSON.stringify({ command, request_id }) + '\n')
  }

  /** Pelo canal, e não como argumento: um mpv antigo que não conheça algum ajuste só o ignora, em vez de não abrir. */
  private styleSubs(sub: SubStyle) {
    for (const [name, value] of mpvSubProps(sub)) this.write(['set_property', name, value])
  }

  /** Pedido da tela do player (pausar, avançar, trocar faixa…). Pedido inválido é ignorado. */
  command(cmd: PlayerCommand) {
    if (cmd?.type === 'sub-style') {
      const sub = cleanSubStyle(cmd.style)
      const before = this.opened?.opts.sub
      this.styleSubs(sub)
      // mudar o sub-ass-override recomeça a legenda e perde a fala que está na tela: escolhida de novo, ela volta
      const sid = this.state.tracks.find((t) => t.type === 'sub' && t.selected)?.id
      if (sid !== undefined && before?.force !== sub.force) {
        this.write(['set_property', 'sid', 'no'])
        this.write(['set_property', 'sid', sid])
      }
      // se o mpv travar e for reaberto, a escolha continua
      if (this.opened) this.opened.opts = { ...this.opened.opts, sub }
      return
    }
    if (cmd?.type === 'fit') {
      if (this.opened) this.opened.opts = { ...this.opened.opts, fit: cleanFit(cmd.value) }
      return this.fitVideo()
    }
    // o vídeo parou de chegar e a pessoa pediu "Tentar de novo": é ela que decide quantas vezes
    if (cmd?.type === 'retry') return this.reopen(true)
    const c = mpvCommand(cmd)
    if (c) this.write(c)
  }

  /** O player fechou: o próximo vídeo começa na velocidade normal (o volume fica). */
  resetSpeed() {
    this.state = { ...this.state, speed: INITIAL_STATE.speed }
  }

  get current(): PlayerState {
    return this.state
  }

  /** O vídeo aberto, como foi pedido; null sem vídeo. */
  get source(): PlayOptions | null {
    return this.opened?.opts ?? null
  }

  stop() {
    this.run++
    this.unwatch()
    this.opened = null
    // o próximo player lê este estado ao abrir: do vídeo que passou só ficam o som e a velocidade
    const { volume, muted, speed } = this.state
    this.state = { ...INITIAL_STATE, volume, muted, speed }
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const proc = this.proc
    this.proc = null
    if (this.socket) {
      this.write(['quit'])
      this.socket.destroy()
      this.socket = null
    }
    if (proc && proc.exitCode === null) {
      // dá um instante para o "quit" e encerra na marra se precisar
      setTimeout(() => {
        if (proc.exitCode === null) proc.kill()
      }, 500).unref?.()
    }
  }

  get playing() {
    return this.proc !== null
  }
}

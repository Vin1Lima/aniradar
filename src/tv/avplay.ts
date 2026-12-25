// O player da Samsung (AVPlay). Ele recusa chamadas fora de hora: cada função só vale em alguns estados, e
// durante um pulo não aceita nada até responder. Aqui os pedidos esperam a vez.
import type { Video, VideoEvents, VideoTrack } from './video'

export interface AvListener {
  onbufferingstart(): void
  onbufferingprogress(percent: number): void
  onbufferingcomplete(): void
  oncurrentplaytime(ms: number): void
  onstreamcompleted(): void
  onerror(name: string): void
  onsubtitlechange(duration: number | string, text: string, type?: unknown, attributes?: unknown): void
}

export interface AvPlayApi {
  getState(): string
  open(url: string): void
  close(): void
  stop(): void
  setListener(l: AvListener): void
  setDisplayRect(x: number, y: number, w: number, h: number): void
  setDisplayMethod(method: string): void
  prepareAsync(ok?: () => void, err?: (e: unknown) => void): void
  play(): void
  pause(): void
  seekTo(ms: number, ok?: () => void, err?: (e: unknown) => void): void
  getDuration(): number
  getCurrentTime(): number
  getTotalTrackInfo(): { index: number; type: string; extra_info: string }[]
  getCurrentStreamInfo(): { index: number; type: string; extra_info: string }[]
  setSelectTrack(type: string, index: number): void
  setSilentSubtitle(on: boolean): void
  setStreamingProperty(name: string, value: string): void
  suspend(): void
  restore(): void
}

/** o AVPlay trabalha sempre nesta medida, mesmo em TV 4K */
const SCREEN: [number, number, number, number] = [0, 0, 1920, 1080]
/** a TV às vezes não responde a um pulo: depois disto os botões voltam a valer */
const SEEK_TIMEOUT_MS = 15_000

const nameOf = (e: unknown): string => {
  if (typeof e === 'string') return e
  const { name, message } = (e ?? {}) as { name?: string; message?: string }
  return [name, message].filter(Boolean).join(' ')
}

function messageFor(e: unknown): string {
  const name = nameOf(e)
  if (/NOT_SUPPORTED/.test(name)) return 'A TV não toca este formato de vídeo.'
  if (/CONNECTION_FAILED|NO_SUCH_FILE|INVALID_URI/.test(name)) return 'O vídeo parou de chegar.'
  return 'A TV não conseguiu tocar este vídeo.'
}

const CODEC: Record<string, string> = { aacl: 'aac', aach: 'aac', mp4a: 'aac', ec3: 'eac3' }

function parseInfo(json: string): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(json)
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export function createAvPlay(api: AvPlayApi): Video {
  /** muda a cada vídeo: resposta atrasada do anterior não vale */
  let run = 0
  let on: VideoEvents | null = null
  let wantPlay = true
  let seeking = false
  let target: number | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let audioWanted: number | null = null
  let textWanted: number | null | undefined
  let failed = false
  /** muda a cada pulo: só a resposta do último vale */
  let jumps = 0
  /** lugar de onde continuar, quando a TV só pula com o vídeo já andando */
  let retry: number | null = null
  /** voltando ao lugar guardado: o tempo do começo do vídeo não interessa a ninguém */
  let returning = false
  let finished = false
  /** o app saiu da tela (tecla Home) */
  let hidden = false
  let suspended = false

  const state = () => api.getState()
  const active = () => ['READY', 'PLAYING', 'PAUSED'].indexOf(state()) >= 0
  const onScreen = () => ['PLAYING', 'PAUSED'].indexOf(state()) >= 0
  /** Uma chamada que a TV recusou não derruba o app. */
  const attempt = (fn: () => void): boolean => {
    try {
      fn()
      return true
    } catch {
      return false
    }
  }

  function fail(e: unknown) {
    if (failed) return
    failed = true
    on?.error(messageFor(e))
  }

  /** Põe em prática o que foi pedido enquanto a TV não podia atender. */
  function settle() {
    if (seeking || failed) return
    if (hidden) {
      if (!suspended && onScreen()) suspended = attempt(() => api.suspend())
      return
    }
    if (!active()) return
    if (target !== null) return jump()
    if (wantPlay && state() !== 'PLAYING') attempt(() => api.play())
    if (audioWanted !== null && state() === 'PLAYING') {
      const index = audioWanted
      audioWanted = null
      attempt(() => api.setSelectTrack('AUDIO', index))
    }
    if (textWanted !== undefined && state() !== 'READY') {
      const index = textWanted
      textWanted = undefined
      attempt(() => api.setSilentSubtitle(index === null))
      if (index !== null) attempt(() => api.setSelectTrack('TEXT', index))
    }
    if (!wantPlay && state() === 'PLAYING') attempt(() => api.pause())
  }

  function jump(first = false) {
    const my = run
    const id = ++jumps
    const to = target!
    target = null
    seeking = true
    finished = false
    let over = false
    const done = (ok: boolean) => {
      if (my !== run || id !== jumps) return
      if (over) {
        // respondeu depois do prazo: só agora a TV volta a aceitar pedidos
        if (ok) retry = null
        return settle()
      }
      over = true
      clearTimeout(timer)
      seeking = false
      returning = false
      // recusado antes de tocar: algumas TVs só pulam com o vídeo já andando
      if (!ok && first && target === null) retry = to
      const last = target === null
      settle()
      if (last && !first) on?.seeked()
    }
    timer = setTimeout(() => done(false), SEEK_TIMEOUT_MS)
    if (!attempt(() => api.seekTo(Math.round(to * 1000), () => done(true), () => done(false)))) done(false)
  }

  function reset() {
    const wasSuspended = suspended
    run++
    clearTimeout(timer)
    seeking = false
    target = null
    retry = null
    returning = false
    finished = false
    suspended = false
    audioWanted = null
    textWanted = undefined
    failed = false
    if (state() !== 'NONE' || wasSuspended) {
      attempt(() => api.stop())
      attempt(() => api.close())
    }
  }

  function tracks(type: string, langKey: string): VideoTrack[] {
    if (seeking) return []
    let list: VideoTrack[] = []
    attempt(() => {
      const current = api.getCurrentStreamInfo().filter((t) => t.type === type)[0]
      list = api
        .getTotalTrackInfo()
        .filter((t) => t.type === type)
        .map((t) => {
          const info = parseInfo(t.extra_info)
          const lang = String(info[langKey] ?? info.language ?? '').trim()
          const codec = String(info.fourCC ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
          return {
            index: t.index,
            ...(lang && lang !== 'und' && lang !== 'unknown' ? { lang } : {}),
            ...(codec ? { codec: CODEC[codec] ?? codec } : {}),
            selected: current?.index === t.index,
          }
        })
    })
    return list
  }

  return {
    open(url, start, events, ua) {
      reset()
      const my = run
      const mine = () => my === run
      on = events
      wantPlay = true
      const ok = () => {
        if (!mine() || failed) return
        const ms = api.getDuration()
        events.ready(ms > 0 ? ms / 1000 : null)
        // legenda própria: a da TV fica calada até alguém escolher uma dela
        if (textWanted === undefined) textWanted = null
        if (start) {
          target = start
          jump(true)
        } else settle()
      }
      try {
        api.open(url)
        // só vale entre abrir e preparar; uma TV que recuse segue do jeito dela
        if (ua) attempt(() => api.setStreamingProperty('USER_AGENT', ua))
        api.setListener({
          onbufferingstart: () => mine() && events.buffering(0),
          onbufferingprogress: (p) => mine() && events.buffering(p),
          onbufferingcomplete: () => mine() && events.buffering(null),
          oncurrentplaytime: (ms) => {
            if (!mine() || failed || finished || returning) return
            if (retry !== null) {
              returning = true
              target = retry
              retry = null
              return settle()
            }
            events.time(ms / 1000)
          },
          onstreamcompleted: () => {
            if (!mine()) return
            finished = true
            events.ended()
          },
          onerror: (name) => mine() && fail(name),
          onsubtitlechange: (duration, text) => mine() && events.text(String(text ?? ''), Number(duration) / 1000 || 4),
        })
        api.setDisplayRect(...SCREEN)
        attempt(() => api.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'))
        api.prepareAsync(ok, (e) => mine() && fail(e))
      } catch (e) {
        fail(e)
      }
    },
    play() {
      wantPlay = true
      settle()
    },
    pause() {
      wantPlay = false
      settle()
    },
    seek(to) {
      target = to
      settle()
    },
    audio: () => tracks('AUDIO', 'language'),
    texts: () => tracks('TEXT', 'track_lang'),
    setAudio(index) {
      audioWanted = index
      settle()
    },
    setText(index) {
      textWanted = index
      settle()
    },
    suspend() {
      hidden = true
      settle()
    },
    resume() {
      hidden = false
      if (!on) return
      // só se retoma o que foi suspenso: a TV recusa o resto, e o vídeo pareceria com defeito
      const back = suspended
      suspended = false
      if (back && !attempt(() => api.restore())) fail('restore')
      else settle()
    },
    close() {
      reset()
      on = null
    },
  }
}

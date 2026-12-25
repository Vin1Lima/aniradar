// O vídeo aberto na TV: junta o player do aparelho, as faixas e as legendas do serviço, e guarda tudo no mesmo
// estado que o player do PC usa.
import { INITIAL_STATE } from '../lib/playerState'
import type { MpvTrack, PlayerCommand, PlayerState } from '../lib/playerState'
import { activeLines, cleanLine, decodeText, NO_LINES, parseSubs } from './subtitles'
import type { Lines, TvCue } from './subtitles'
import type { Video, VideoTrack } from './video'

export interface TvOpen {
  url: string
  title: string
  /** legendas soltas no torrent, já como endereço do serviço */
  subFiles?: string[]
  /** segundo onde continuar */
  start?: number
  /** "Preferir dublado" */
  dub?: boolean
  /** como o player se apresenta ao servidor do vídeo (os do Blogger só atendem quem pediu o endereço) */
  ua?: string
}

export interface TvView {
  state: PlayerState
  /** as falas na tela agora */
  lines: Lines
  /** aviso do aparelho, como um som que ele não toca */
  notice?: string
}

export interface TvPlayerEvents {
  onStarted(): void
  onError(message: string): void
}

export interface TvPlayer {
  get(): TvView
  subscribe(cb: () => void): () => void
  open(o: TvOpen): void
  command(cmd: PlayerCommand): void
  close(): void
  /** o app saiu da tela, ou voltou */
  hide(): void
  show(): void
}

interface MkvInfo {
  ready: boolean
  audio: { codec: string; lang?: string; title?: string }[]
  subs: { number: number; codec: string; lang?: string; title?: string; forced: boolean }[]
  chapters: { time: number; title?: string }[]
}

type SubSource = { from: 'mkv'; number: number } | { from: 'file'; url: string } | { from: 'video'; index: number }

const TICK_MS = 100
/** segurar a seta: espera a pessoa parar para pedir um pulo só */
const SEEK_WAIT_MS = 400
const INFO_EVERY_MS = 500
const INFO_TRIES = 120
/** o serviço manda as falas de um pedaço; perto do fim dele, pede mais */
const CUES_EVERY_MS = 1000
const CUES_SPAN = 90
const CUES_MARGIN = 15

/** Sons que nenhuma TV Samsung toca (a licença acabou em 2018, e antes só por HDMI). */
const NO_SOUND = /^(dts|truehd|mlp|flac)/
const sounds = (codec?: string) => !codec || !NO_SOUND.test(codec)

const base = (lang?: string) => (lang ?? '').toLowerCase().split(/[-_]/)[0]
const isPortuguese = (t: { lang?: string }) => ['pt', 'por', 'pob', 'ptbr'].indexOf(base(t.lang)) >= 0
const isEnglish = (t: { lang?: string }) => ['en', 'eng'].indexOf(base(t.lang)) >= 0

function subScore(t: MpvTrack): number {
  const name = `${t.lang ?? ''} ${t.title ?? ''}`
  if (isPortuguese(t)) {
    const place = /\bpt-?br\b|\bpob\b|bra[sz]il/i.test(name) ? 10 : /pt-pt|portugal|europ/i.test(name) ? -10 : 0
    return (t.forced ? 20 : 100) + place
  }
  if (isEnglish(t)) return t.forced ? 5 : 50
  return !t.lang && t.external ? 30 : 0
}

/** A legenda que começa ligada: em português, senão em inglês; com áudio em português, só a das placas. */
export function pickSub(tracks: MpvTrack[]): MpvTrack | null {
  const subs = tracks.filter((t) => t.type === 'sub')
  const audio = tracks.filter((t) => t.type === 'audio' && t.selected)[0]
  if (audio && isPortuguese(audio)) return subs.filter((t) => t.forced && isPortuguese(t))[0] ?? null
  return subs.reduce<MpvTrack | null>((best, t) => (subScore(t) > (best ? subScore(best) : 0) ? t : best), null)
}

const FILE_LANG: [RegExp, string][] = [
  [/pt[-_. ]?br|bra[sz]il|\bpob\b/i, 'pt-BR'],
  [/portugu|\b(pt|por)\b/i, 'por'],
  [/engl|ingl|\b(en|eng)\b/i, 'eng'],
  [/espa|span|\b(es|spa)\b/i, 'spa'],
]

function fileTrack(path: string): Pick<MpvTrack, 'lang' | 'title' | 'codec' | 'forced'> {
  const name = path.split('/').pop() ?? ''
  const codec = name.split('.').pop()?.toLowerCase()
  const stem = name.replace(/\.[^.]+$/, '')
  // só o fim do nome diz o idioma: o começo é o título do filme
  const tail = stem.split(/[._ [\]()]+/).slice(-3).join('.')
  const lang = FILE_LANG.filter(([re]) => re.test(tail))[0]?.[1]
  return { ...(lang ? { lang } : { title: stem }), codec, ...(/forced|for[cç]ad/i.test(tail) ? { forced: true } : {}) }
}

export function createTvPlayer(video: Video, events: TvPlayerEvents): TvPlayer {
  let view: TvView = { state: INITIAL_STATE, lines: NO_LINES }
  let listeners: (() => void)[] = []
  let run = 0
  let opened: TvOpen | null = null
  let info: MkvInfo | null = null
  let files: { url: string; track: ReturnType<typeof fileTrack> }[] = []
  /** quantas buscas (faixas do arquivo, nomes das legendas soltas) ainda faltam responder */
  let waiting = 0
  let decided = false
  let failed = false
  let sources: Record<number, SubSource> = {}
  let audioIndex: Record<number, number> = {}

  let sub: SubSource | null = null
  let cues: TvCue[] = []
  let cuesFrom = 0
  let cuesUntil = -1
  let cuesAsked = 0
  let cuesBusy = false
  /** o tempo que o player disse por último, e quando: entre um aviso e outro, as falas seguem o relógio */
  let clock = { time: 0, at: 0 }
  let ticker: ReturnType<typeof setInterval> | undefined
  let seekTimer: ReturnType<typeof setTimeout> | undefined
  let textTimer: ReturnType<typeof setTimeout> | undefined

  function set(changes: Partial<PlayerState>, more: Partial<Omit<TvView, 'state'>> = {}) {
    view = { ...view, ...more, state: { ...view.state, ...changes } }
    for (const cb of listeners.slice()) cb()
  }

  function setLines(lines: Lines) {
    if (lines.top.join('\0') + '\u0001' + lines.bottom.join('\0') === view.lines.top.join('\0') + '\u0001' + view.lines.bottom.join('\0')) return
    set({}, { lines })
  }

  /* ---------- faixas ---------- */
  const service = () => {
    const m = opened?.url.match(/^(https?:\/\/[^/]+)\/stream\/([^/]+)\/(\d+)$/)
    return m ? { root: m[1], hash: m[2], subs: `${m[1]}/subs/${m[2]}/${m[3]}` } : null
  }

  async function loadInfo(my: number, url: string) {
    for (let i = 0; i < INFO_TRIES; i++) {
      const data = await getJson<MkvInfo>(url)
      if (my !== run) return
      if (!data) break
      if (data.ready) {
        info = data
        break
      }
      await new Promise((r) => setTimeout(r, INFO_EVERY_MS))
      if (my !== run) return
    }
    if (info?.audio.length && !info.audio.some((t) => sounds(t.codec))) {
      const text = `A TV não toca o som desta versão (${info.audio[0].codec.toUpperCase()}).`
      if (!view.state.started) return fail(my, text)
      set({}, { notice: `${text} Escolha outra em Versões.` })
    }
    waiting--
    decide()
  }

  async function loadFiles(my: number, root: string, hash: string, urls: string[]) {
    const data = await getJson<{ files?: { index: number; name: string }[] }>(`${root}/torrents/${hash}`)
    if (my !== run) return
    files = urls.map((url) => {
      const index = Number(url.split('/').pop())
      return { url, track: fileTrack(data?.files?.filter((f) => f.index === index)[0]?.name ?? 'Legenda') }
    })
    waiting--
    decide()
  }

  /** Uma vez por vídeo, com ele já tocando e as faixas conhecidas: o áudio e a legenda que começam ligados. */
  function decide() {
    // durante um pulo a TV não diz que faixas há
    if (decided || waiting > 0 || !view.state.started || view.state.seeking || failed) return
    decided = true
    sources = {}
    audioIndex = {}
    const tracks: MpvTrack[] = []
    const add = (t: Omit<MpvTrack, 'id' | 'selected' | 'external'> & Partial<MpvTrack>) => {
      const track: MpvTrack = { selected: false, external: false, ...t, id: tracks.length + 1 }
      tracks.push(track)
      return track.id
    }
    const own = video.audio()
    const named = info && info.audio.length === own.length ? info.audio : []
    own.forEach((t: VideoTrack, i) => {
      const { lang = t.lang, title, codec = t.codec } = named[i] ?? {}
      audioIndex[add({ type: 'audio', lang, title, codec, selected: t.selected })] = t.index
    })
    info?.subs.forEach((s) => {
      sources[add({ type: 'sub', lang: s.lang, title: s.title, codec: s.codec, ...(s.forced ? { forced: true } : {}) })] = {
        from: 'mkv',
        number: s.number,
      }
    })
    files.forEach((f) => {
      sources[add({ type: 'sub', external: true, ...f.track })] = { from: 'file', url: f.url }
    })
    if (!Object.keys(sources).length) {
      video.texts().forEach((t) => {
        sources[add({ type: 'sub', lang: t.lang, codec: t.codec })] = { from: 'video', index: t.index }
      })
    }
    set({ tracks, chapters: info?.chapters ?? [] })

    const audio = tracks.filter((t) => t.type === 'audio')
    const now = audio.filter((t) => t.selected)[0]
    const playable = audio.filter((t) => sounds(t.codec))
    const dubbed = opened?.dub ? playable.filter(isPortuguese)[0] : undefined
    const instead = now && !sounds(now.codec) ? (playable.filter((t) => base(t.lang) === base(now.lang))[0] ?? playable[0]) : undefined
    const wanted = dubbed ?? instead
    if (wanted && !wanted.selected) selectAudio(wanted.id)
    const first = pickSub(view.state.tracks)
    if (first) selectSub(first.id)
  }

  const mark = (type: MpvTrack['type'], id: number | null) =>
    view.state.tracks.map((t) => (t.type === type ? { ...t, selected: t.id === id } : t))

  function selectAudio(id: number) {
    if (audioIndex[id] === undefined) return
    video.setAudio(audioIndex[id])
    set({ tracks: mark('audio', id) })
  }

  function selectSub(id: number | null) {
    const next = id === null ? null : sources[id]
    if (next === undefined) return
    if (sub?.from === 'video' || next?.from === 'video') video.setText(next?.from === 'video' ? next.index : null)
    sub = next
    forgetCues()
    set({ tracks: mark('sub', id) }, { lines: NO_LINES })
    if (next?.from === 'file') void loadSubFile(run, next)
    else tick()
  }

  /* ---------- falas ---------- */
  function forgetCues() {
    cues = []
    cuesFrom = 0
    cuesUntil = -1
    cuesAsked = 0
    cuesBusy = false
    clearTimeout(textTimer)
  }

  async function loadSubFile(my: number, from: SubSource & { from: 'file' }) {
    let text = ''
    try {
      const res = await fetch(from.url)
      if (res.ok) text = decodeText(await res.arrayBuffer())
    } catch {
      // sem a legenda: o vídeo segue
    }
    if (my !== run || sub !== from) return
    cues = parseSubs(text)
    tick()
  }

  async function loadCues(my: number, from: SubSource & { from: 'mkv' }, at: number) {
    const url = service()?.subs
    if (!url) return
    cuesBusy = true
    cuesAsked = Date.now()
    const data = await getJson<{ cues: { start: number; end: number; text: string }[]; until: number | null }>(
      `${url}/${from.number}?at=${Math.max(0, Math.round(at * 10) / 10)}`,
    )
    if (my !== run || sub !== from) return
    cuesBusy = false
    if (!data) return
    cues = data.cues.reduce<TvCue[]>((list, c) => {
      const clean = cleanLine(c.text)
      if (clean) list.push({ start: c.start, end: c.end, ...clean })
      return list
    }, [])
    cuesFrom = at - 1
    cuesUntil = Math.min(data.until ?? Infinity, at + CUES_SPAN)
    tick()
  }

  function tick() {
    const { state } = view
    if (!state.started || state.seeking || !sub || sub.from === 'video') return
    const moving = !state.paused && !state.buffering && !state.ended
    const time = clock.time + (moving ? Math.min(1, (Date.now() - clock.at) / 1000) : 0) - state.subDelay
    if (sub.from === 'mkv' && !cuesBusy && Date.now() - cuesAsked >= CUES_EVERY_MS && (time < cuesFrom || time > cuesUntil - CUES_MARGIN)) {
      void loadCues(run, sub, time)
    }
    setLines(activeLines(cues, time))
  }

  /* ---------- vídeo ---------- */
  function fail(my: number, message: string) {
    if (my !== run || failed) return
    failed = true
    stop()
    set({ buffering: false, seeking: false })
    events.onError(message)
  }

  function stop() {
    run++
    clearInterval(ticker)
    clearTimeout(seekTimer)
    seekTimer = undefined
    clearTimeout(textTimer)
    video.close()
  }

  function open(o: TvOpen) {
    stop()
    const my = run
    opened = o
    info = null
    files = []
    waiting = 0
    decided = false
    failed = false
    sub = null
    forgetCues()
    clock = { time: o.start ?? 0, at: Date.now() }
    view = { state: { ...INITIAL_STATE, time: o.start ?? 0 }, lines: NO_LINES }
    set({})
    const from = service()
    if (from) {
      waiting++
      void loadInfo(my, from.subs)
      if (o.subFiles?.length) {
        waiting++
        void loadFiles(my, from.root, from.hash, o.subFiles)
      }
    }
    ticker = setInterval(tick, TICK_MS)
    const mine = (fn: () => void) => {
      if (my === run) fn()
    }
    video.open(o.url, o.start, {
      ready: (duration) => mine(() => set({ duration })),
      time: (time) =>
        mine(() => {
          if (view.state.seeking) return
          clock = { time, at: Date.now() }
          const first = !view.state.started
          set({ time, started: true, ended: false })
          if (first) events.onStarted()
          decide()
        }),
      buffering: (percent) => mine(() => set({ buffering: percent !== null, bufferPercent: percent })),
      seeked: () =>
        mine(() => {
          if (seekTimer) return
          clock = { time: view.state.time, at: Date.now() }
          set({ seeking: false })
          decide()
        }),
      ended: () => mine(() => set({ ended: true, buffering: false, time: view.state.duration ?? view.state.time }, { lines: NO_LINES })),
      error: (message) => fail(my, message),
      text: (text, secs) =>
        mine(() => {
          if (sub?.from !== 'video') return
          const clean = cleanLine(text)
          clearTimeout(textTimer)
          setLines(clean ? { top: [], bottom: [clean.text] } : NO_LINES)
          textTimer = setTimeout(() => setLines(NO_LINES), secs * 1000)
        }),
    }, o.ua)
  }

  function seek(to: number) {
    const { duration, ended, started } = view.state
    if (!opened || failed || (!started && !ended)) return
    const time = Math.max(0, duration ? Math.min(to, duration - 2) : to)
    // depois do fim a TV já soltou o vídeo
    if (ended) return open({ ...opened, start: time || undefined })
    set({ time, seeking: true }, { lines: NO_LINES })
    clearTimeout(seekTimer)
    seekTimer = setTimeout(() => {
      seekTimer = undefined
      cuesAsked = 0
      video.seek(view.state.time)
    }, SEEK_WAIT_MS)
  }

  function pause(on: boolean) {
    if (!opened || failed) return
    clock = { time: view.state.time, at: Date.now() }
    set({ paused: on })
    if (on) video.pause()
    else video.play()
  }

  return {
    get: () => view,
    subscribe(cb) {
      listeners.push(cb)
      return () => {
        listeners = listeners.filter((l) => l !== cb)
      }
    },
    open,
    command(cmd) {
      switch (cmd.type) {
        case 'pause':
          return pause(cmd.value)
        case 'toggle-pause':
          return pause(!view.state.paused)
        case 'seek':
          return seek(cmd.to)
        case 'seek-by':
          return seek(view.state.time + cmd.by)
        case 'track':
          if (cmd.kind === 'sub') selectSub(cmd.id)
          else if (cmd.id !== null) selectAudio(cmd.id)
          return
        case 'sub-delay':
          set({ subDelay: Math.round(Math.min(30, Math.max(-30, cmd.value)) * 10) / 10 })
          cuesAsked = 0
          return tick()
      }
    },
    close() {
      stop()
      opened = null
      view = { state: INITIAL_STATE, lines: NO_LINES }
      set({})
    },
    hide: () => opened && !failed && video.suspend(),
    show: () => opened && !failed && video.resume(),
  } as TvPlayer
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url)
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

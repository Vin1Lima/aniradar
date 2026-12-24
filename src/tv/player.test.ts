import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createTvPlayer } from './player'
import type { Video, VideoEvents, VideoTrack } from './video'

const HASH = 'a'.repeat(40)
const URL1 = `http://127.0.0.1:8787/stream/${HASH}/0`

function fakeVideo(audio: VideoTrack[] = [], texts: VideoTrack[] = []) {
  const v = {
    on: null as unknown as VideoEvents,
    opened: [] as [string, number | undefined][],
    did: [] as string[],
    api: null as unknown as Video,
  }
  v.api = {
    open(url, start, on) {
      v.on = on
      v.opened.push([url, start])
    },
    play: () => void v.did.push('play'),
    pause: () => void v.did.push('pause'),
    seek: (to) => void v.did.push(`seek ${to}`),
    audio: () => audio,
    texts: () => texts,
    setAudio: (i) => void v.did.push(`audio ${i}`),
    setText: (i) => void v.did.push(`text ${i}`),
    suspend: () => void v.did.push('suspend'),
    resume: () => void v.did.push('resume'),
    close: () => void v.did.push('close'),
  }
  return v
}

const mkv = (o: object = {}) => ({
  ready: true,
  audio: [
    { number: 2, codec: 'aac', lang: 'jpn', title: 'Japonês' },
    { number: 3, codec: 'ac3', lang: 'por', title: 'Dublado' },
  ],
  subs: [
    { number: 4, codec: 'ass', lang: 'eng', title: 'English', forced: false },
    { number: 5, codec: 'ass', lang: 'por', title: 'Placas', forced: true },
    { number: 6, codec: 'ass', lang: 'por', title: 'Português (Brasil)', forced: false },
  ],
  chapters: [{ time: 0, title: 'Opening' }],
  ...o,
})
const AUDIO: VideoTrack[] = [
  { index: 1, lang: 'jpn', codec: 'aac', selected: true },
  { index: 2, lang: 'por', codec: 'ac3', selected: false },
]

let routes: Record<string, unknown>
let asked: string[]
beforeEach(() => {
  vi.useFakeTimers()
  asked = []
  routes = {}
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    const path = url.replace('http://127.0.0.1:8787', '')
    const key = Object.keys(routes).find((k) => path.startsWith(k))
    if (!key) return new Response('', { status: 404 })
    const body = routes[key]
    return new Response(typeof body === 'string' ? body : JSON.stringify(body))
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const flush = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

function start(v: ReturnType<typeof fakeVideo>, opts = {}) {
  const events = { onStarted: vi.fn(), onError: vi.fn() }
  const player = createTvPlayer(v.api, events)
  player.open({ url: URL1, title: 'X', ...opts })
  return { player, events }
}
const chosen = (p: { get(): { state: { tracks: { type: string; selected: boolean; title?: string }[] } } }, type: string) =>
  p.get().state.tracks.find((t) => t.type === type && t.selected)?.title

it('começa, avisa uma vez e escolhe a legenda completa em português', async () => {
  routes[`/subs/${HASH}/0/6`] = { cues: [{ start: 1, end: 3, text: '{\\i1}Olá' }], until: 200 }
  routes[`/subs/${HASH}/0`] = mkv()
  const v = fakeVideo(AUDIO)
  const { player, events } = start(v, { start: 90 })
  expect(v.opened).toEqual([[URL1, 90]])
  v.on.ready(1400)
  expect(events.onStarted).not.toHaveBeenCalled()
  v.on.time(1)
  v.on.time(1.2)
  expect(events.onStarted).toHaveBeenCalledTimes(1)
  await flush(1000)
  expect(chosen(player, 'sub')).toBe('Português (Brasil)')
  expect(chosen(player, 'audio')).toBe('Japonês')
  expect(player.get().state.chapters).toEqual([{ time: 0, title: 'Opening' }])
  expect(player.get().lines.bottom).toEqual(['Olá'])
})

it('preferir dublado: áudio em português e só a legenda das placas', async () => {
  routes[`/subs/${HASH}/0/5`] = { cues: [], until: 200 }
  routes[`/subs/${HASH}/0`] = mkv()
  const v = fakeVideo(AUDIO)
  const { player } = start(v, { dub: true })
  v.on.ready(1400)
  v.on.time(0.5)
  await flush(1000)
  expect(v.did).toContain('audio 2')
  expect(chosen(player, 'audio')).toBe('Dublado')
  expect(chosen(player, 'sub')).toBe('Placas')
})

it('o som padrão que a TV não toca dá lugar a um que toca', async () => {
  routes[`/subs/${HASH}/0`] = mkv({
    audio: [{ number: 2, codec: 'dts', lang: 'eng' }, { number: 3, codec: 'ac3', lang: 'eng' }],
    subs: [],
  })
  const v = fakeVideo([{ index: 1, selected: true }, { index: 2, selected: false }])
  start(v)
  v.on.ready(1400)
  v.on.time(0.5)
  await flush(1000)
  expect(v.did).toContain('audio 2')
})

it('arquivo só com som que a TV não toca: avisa antes de começar, para tentar outra versão', async () => {
  routes[`/subs/${HASH}/0`] = mkv({ audio: [{ number: 2, codec: 'dts' }], subs: [] })
  const v = fakeVideo([])
  const { events } = start(v)
  await flush(1000)
  expect(events.onError).toHaveBeenCalledTimes(1)
  expect(events.onError.mock.calls[0][0]).toContain('DTS')
  expect(v.did).toContain('close')
})

it('legenda solta no torrent entra com o idioma do nome do arquivo', async () => {
  routes['/torrents/'] = { files: [{ index: 0, name: 'a/Filme.mp4' }, { index: 3, name: 'a/Filme.pt-BR.srt' }, { index: 4, name: 'a/Filme.eng.srt' }] }
  routes[`/stream/${HASH}/3`] = '1\n00:00:01,000 --> 00:00:05,000\nOi\n'
  routes[`/subs/${HASH}/0`] = { ready: true, audio: [], subs: [], chapters: [] }
  const v = fakeVideo([])
  const { player } = start(v, { subFiles: [`http://127.0.0.1:8787/stream/${HASH}/4`, `http://127.0.0.1:8787/stream/${HASH}/3`] })
  v.on.ready(100)
  v.on.time(2)
  await flush(1500)
  const subs = player.get().state.tracks.filter((t) => t.type === 'sub')
  expect(subs.map((t) => [t.lang, t.selected, t.external])).toEqual([['eng', false, true], ['pt-BR', true, true]])
  expect(player.get().lines.bottom).toEqual(['Oi'])
})

it('sem legenda do serviço, usa as que a TV lê do arquivo', async () => {
  const v = fakeVideo([], [{ index: 5, lang: 'eng', selected: false }, { index: 6, lang: 'por', selected: false }])
  const { player } = start(v, { url: 'https://cdn/x.mp4' })
  v.on.ready(100)
  v.on.time(1)
  await flush(500)
  expect(v.did).toContain('text 6')
  v.on.text('<i>Oi</i>', 2)
  expect(player.get().lines.bottom).toEqual(['Oi'])
  await flush(2500)
  expect(player.get().lines.bottom).toEqual([])
})

it('segurar a seta soma os pulos e pede um só; o tempo antigo não puxa a barra de volta', async () => {
  const v = fakeVideo([])
  const { player } = start(v)
  v.on.ready(1000)
  v.on.time(100)
  for (let i = 0; i < 5; i++) player.command({ type: 'seek-by', by: 10 })
  expect(player.get().state.time).toBe(150)
  v.on.time(101)
  expect(player.get().state.time).toBe(150)
  await flush(600)
  expect(v.did.filter((d) => d.startsWith('seek'))).toEqual(['seek 150'])
  v.on.seeked()
  v.on.time(151)
  expect(player.get().state.time).toBe(151)
  player.command({ type: 'seek-by', by: 5000 })
  expect(player.get().state.time).toBeLessThan(1000)
})

it('pular pede as falas do lugar novo e tira a fala antiga da tela', async () => {
  routes[`/subs/${HASH}/0/6`] = { cues: [{ start: 1, end: 9, text: 'Antiga' }], until: 60 }
  routes[`/subs/${HASH}/0`] = mkv()
  const v = fakeVideo(AUDIO)
  const { player } = start(v)
  v.on.ready(1400)
  v.on.time(2)
  await flush(1000)
  expect(player.get().lines.bottom).toEqual(['Antiga'])
  routes[`/subs/${HASH}/0/6`] = { cues: [{ start: 598, end: 605, text: 'Nova' }], until: 650 }
  player.command({ type: 'seek', to: 600 })
  expect(player.get().lines.bottom).toEqual([])
  await flush(600)
  v.on.seeked()
  v.on.time(600)
  await flush(1000)
  expect(asked.some((u) => /at=600/.test(u))).toBe(true)
  expect(player.get().lines.bottom).toEqual(['Nova'])
})

it('o atraso da legenda vale na hora', async () => {
  routes[`/subs/${HASH}/0/6`] = { cues: [{ start: 5, end: 6, text: 'Fala' }], until: 60 }
  routes[`/subs/${HASH}/0`] = mkv()
  const v = fakeVideo(AUDIO)
  const { player } = start(v)
  v.on.ready(1400)
  v.on.time(3)
  player.command({ type: 'pause', value: true })
  await flush(1000)
  expect(player.get().lines.bottom).toEqual([])
  player.command({ type: 'sub-delay', value: -2.5 })
  await flush(300)
  expect(player.get().lines.bottom).toEqual(['Fala'])
})

it('ver de novo depois do fim abre o vídeo outra vez', async () => {
  const v = fakeVideo([])
  const { player } = start(v)
  v.on.ready(100)
  v.on.time(99)
  v.on.ended()
  expect(player.get().state.ended).toBe(true)
  player.command({ type: 'seek', to: 0 })
  await flush(600)
  expect(v.opened).toHaveLength(2)
  expect(player.get().state.ended).toBe(false)
})

it('trocar de vídeo descarta o que ainda chega do anterior', async () => {
  let answer!: (r: Response) => void
  vi.stubGlobal('fetch', () => new Promise<Response>((r) => (answer = r)))
  const v = fakeVideo(AUDIO)
  const { player } = start(v)
  const old = answer
  player.open({ url: 'https://cdn/b.mp4', title: 'B' })
  old(new Response(JSON.stringify(mkv())))
  await flush(1000)
  expect(player.get().state.tracks).toEqual([])
})

it('fechar para tudo e volta ao estado inicial', async () => {
  const v = fakeVideo([])
  const { player } = start(v)
  v.on.ready(100)
  v.on.time(5)
  player.close()
  expect(v.did).toContain('close')
  expect(player.get().state.started).toBe(false)
  const n = asked.length
  await flush(10_000)
  expect(asked.length).toBe(n)
})

it('as faixas chegam no meio de um pulo, quando a TV não as mostra: espera o pulo acabar para escolher', async () => {
  routes[`/subs/${HASH}/0`] = mkv({ ready: false })
  const audio: VideoTrack[] = []
  const v = fakeVideo(audio)
  const { player } = start(v, { dub: true })
  v.on.ready(1400)
  v.on.time(0.5)
  player.command({ type: 'seek', to: 200 })
  routes[`/subs/${HASH}/0`] = mkv({ subs: [] })
  await flush(5000)
  expect(v.did).toContain('seek 200')
  audio.push(...AUDIO)
  v.on.seeked()
  await flush(1000)
  expect(chosen(player, 'audio')).toBe('Dublado')
})

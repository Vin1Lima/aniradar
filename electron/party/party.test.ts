// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PartyState } from '../../src/lib/party'
import { INITIAL_STATE } from '../../src/lib/playerState'
import type { PlayerState } from '../../src/lib/playerState'
import { Party } from './party'
import type { ConverterLike, Host } from './party'
import { covers } from './playlist'

const tracks: PlayerState['tracks'] = [
  { id: 1, type: 'audio', selected: true, external: false },
  { id: 2, type: 'audio', selected: false, external: false },
  { id: 1, type: 'sub', selected: true, external: false },
]
let host: Host
let conv: Omit<ConverterLike, 'run' | 'start' | 'stop'> & { run: ConverterLike['run']; start: ReturnType<typeof vi.fn<ConverterLike['start']>>; stop: ReturnType<typeof vi.fn<() => void>> }
let party: Party
let last: PartyState
let tunnelExit: () => void
let roomPort: number
const closeTunnel = vi.fn()

const play = (over: Partial<PlayerState> = {}) => {
  host = {
    state: { ...INITIAL_STATE, started: true, time: 100, duration: 900, tracks, ...over },
    opts: { url: 'http://x/v', title: 'Sintel', wid: '1' },
  }
}
const ready = (from: number, to: number) => {
  conv.run = { id: conv.run?.id ?? 1, start: from, segments: [{ n: 0, from, to }], done: false }
}

beforeEach(() => {
  vi.useFakeTimers()
  closeTunnel.mockClear()
  play({ paused: true })
  let id = 0
  conv = {
    run: null,
    failed: false,
    start: vi.fn<ConverterLike['start']>(async (_mpv, _source, at) => {
      conv.run = { id: ++id, start: at, segments: [], done: false }
    }),
    stop: vi.fn<() => void>(() => {
      conv.run = null
    }),
    tick: vi.fn(async () => {}),
    file: () => null,
    covers: (t) => !!conv.run && covers(conv.run, t),
  }
  party = new Party({
    host: () => host,
    mpvPath: async () => 'mpv.exe',
    cloudflared: () => 'cloudflared.exe',
    converter: async () => conv,
    tunnel: (_file, port, onExit) => {
      tunnelExit = onExit
      roomPort = port
      return { address: Promise.resolve('a-b.trycloudflare.com'), close: closeTunnel }
    },
    pages: {},
    onState: (s) => {
      last = s
    },
  })
})
afterEach(() => {
  party.stop()
  vi.useRealTimers()
})
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

it('abre a sala, dá o endereço e converte o vídeo que está no player', async () => {
  await party.start()
  expect(last).toMatchObject({ status: 'on', address: 'a-b.trycloudflare.com' })
  await wait(1000)
  expect(conv.start).toHaveBeenCalledTimes(1)
  expect(conv.start).toHaveBeenCalledWith('mpv.exe', expect.objectContaining({ url: 'http://x/v', aid: 1, sid: 1 }), 100)
  expect(last.video).toBe('preparing')
  ready(100, 130)
  await wait(500)
  expect(last.video).toBe('ready')
  expect(party.snapshot()).toMatchObject({ title: 'Sintel', paused: true, pos: 100, run: { id: 1, start: 100 } })
})

it('sem o cloudflared, diz o que falta', async () => {
  const p = new Party({ ...party.deps, cloudflared: () => null })
  await p.start()
  expect(last).toMatchObject({ status: 'error', message: expect.stringContaining('cloudflared') })
})

it('pular dentro do que está pronto não recomeça; para longe, sim', async () => {
  await party.start()
  await wait(1000)
  ready(100, 160)
  play({ paused: true, time: 150 })
  await wait(1000)
  expect(conv.start).toHaveBeenCalledTimes(1)
  play({ paused: true, time: 700 })
  await wait(1000)
  expect(conv.start).toHaveBeenCalledTimes(2)
  expect(conv.start).toHaveBeenLastCalledWith('mpv.exe', expect.anything(), 700)
})

it('conversão atrasada com o filme andando não fica recomeçando', async () => {
  play({ time: 100 })
  await party.start()
  for (let i = 0; i < 60; i++) {
    host.state = { ...host.state, time: host.state.time + 1 }
    await wait(1000)
  }
  expect(conv.start).toHaveBeenCalledTimes(1)
  expect(last.video).toBe('slow')
})

it('trocar o áudio converte de novo a partir dali', async () => {
  await party.start()
  await wait(1000)
  ready(100, 160)
  play({ paused: true, time: 120, tracks: tracks.map((t) => (t.type === 'audio' ? { ...t, selected: t.id === 2 } : t)) })
  await wait(1000)
  expect(conv.start).toHaveBeenLastCalledWith('mpv.exe', expect.objectContaining({ aid: 2 }), 120)
})

it('o vídeo fechou: a sala espera o próximo, com o mesmo endereço', async () => {
  await party.start()
  await wait(1000)
  host = { state: INITIAL_STATE, opts: null }
  await wait(1000)
  expect(conv.stop).toHaveBeenCalled()
  expect(last).toMatchObject({ status: 'on', address: 'a-b.trycloudflare.com', video: 'none' })
  expect(party.snapshot()).toMatchObject({ run: null })
  play({ time: 0 })
  await wait(1000)
  expect(conv.start).toHaveBeenCalledTimes(2)
})

it('sala esquecida sem vídeo fecha sozinha', async () => {
  await party.start()
  host = { state: INITIAL_STATE, opts: null }
  await wait(29 * 60_000)
  expect(last.status).toBe('on')
  await wait(2 * 60_000)
  expect(last.status).toBe('off')
  expect(closeTunnel).toHaveBeenCalled()
})

it('encerrar fecha o túnel e a conversão; túnel que cai sozinho vira aviso', async () => {
  await party.start()
  await wait(1000)
  party.stop()
  expect(closeTunnel).toHaveBeenCalled()
  expect(last).toEqual({ status: 'off', viewers: 0, video: 'none' })
  await party.start()
  tunnelExit()
  expect(last).toMatchObject({ status: 'error', message: expect.stringContaining('endereço') })
  expect(conv.run).toBeNull()
})

it('encerrar enquanto o túnel ainda abre não deixa nada ligado', async () => {
  let open: (a: string) => void = () => {}
  const p = new Party({
    ...party.deps,
    tunnel: () => ({ address: new Promise((ok) => (open = ok)), close: closeTunnel }),
  })
  const starting = p.start()
  await wait(100)
  p.stop()
  open('x.trycloudflare.com')
  await starting
  expect(last.status).toBe('off')
  expect(closeTunnel).toHaveBeenCalled()
})

it('lembra se a atividade foi avisada do endereço, só enquanto a sala está aberta', async () => {
  party.setFixed(true)
  expect(party.current.fixed).toBeUndefined()
  await party.start()
  party.setFixed(true)
  expect(last).toMatchObject({ status: 'on', fixed: true })
  await wait(1000)
  expect(last.fixed).toBe(true)
  party.stop()
  expect(last.fixed).toBeUndefined()
})

it('mostra quem quer entrar, e a resposta vale até a sala fechar', async () => {
  vi.useRealTimers() // o de mentira segura a rede
  const ask = () => fetch(`http://127.0.0.1:${roomPort}/estado?v=&id=pessoa001&g=amigos`).then((r) => r.json())
  await party.start()
  const { wait: n } = await ask()
  await vi.waitFor(() => expect(last.asking).toBeDefined(), 3000)
  expect(last.asking).toEqual([n])
  party.answer(n, true)
  expect(last.asking).toBeUndefined()
  expect(await ask()).toMatchObject({ title: 'Sintel' })

  party.stop()
  await party.start()
  expect(await ask()).toEqual({ wait: expect.any(Number) })
})

it('dá um link com a chave da sala; fechou, some, e a próxima sala tem outra', async () => {
  await party.start()
  const first = last.link
  expect(first).toMatch(/^https:\/\/a-b\.trycloudflare\.com\/#[\w-]{22,}$/)
  party.stop()
  expect(last.link).toBeUndefined()
  await party.start()
  expect(last.link).not.toBe(first)
})

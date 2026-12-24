// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { makeTorrent, noise, seed } from '../test/seeder.ts'
import type { Fake, Seeder } from '../test/seeder.ts'
import { createTvEngine } from './engine.ts'
import type { TvEngine } from './engine.ts'

const KB = 1024
const PIECE = 64 * KB
let engine: TvEngine
let seeders: Seeder[] = []

async function start(fake: Fake, opts: Parameters<typeof seed>[1] = {}, limit = 8 * PIECE) {
  const s = await seed(fake, opts)
  seeders.push(s)
  engine = createTvEngine({ limit, peers: [s.address], discovery: false })
  return s
}

function read(hash: string, index: number, start: number, end: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const { stream, close } = engine.open(hash, index)!.createStream({ start, end })
    const parts: Buffer[] = []
    stream.on('data', (c: Buffer) => parts.push(c))
    stream.on('end', () => {
      close()
      resolve(Buffer.concat(parts))
    })
    stream.on('error', reject)
  })
}

const until = async (ok: () => boolean) => {
  const limit = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > limit) throw new Error('não aconteceu a tempo')
    await new Promise((r) => setTimeout(r, 10))
  }
}

afterEach(async () => {
  await engine?.destroy()
  seeders.forEach((s) => s.close())
  seeders = []
})

const film = (pieces: number) => makeTorrent([{ path: ['filme.mkv'], data: noise(pieces * PIECE - 1000) }], PIECE)

describe('motor de torrent da TV', () => {
  it('lê o vídeo inteiro de um .torrent, igual ao original', async () => {
    const fake = film(6)
    await start(fake)
    const hash = await engine.add(fake.torrent)
    expect(hash).toBe(fake.infoHash)
    expect(engine.info(hash)).toMatchObject({ ready: true, name: 'filme.mkv', files: [{ index: 0, isVideo: true }] })
    const got = await read(hash, 0, 0, fake.data.length - 1)
    expect(got.equals(fake.data)).toBe(true)
  })

  it('com um magnet, busca os dados do torrent com quem o tem', async () => {
    const fake = film(3)
    await start(fake)
    const hash = await engine.add(`magnet:?xt=urn:btih:${fake.infoHash}`)
    expect(engine.info(hash)).toMatchObject({ ready: false, files: [] })
    await until(() => engine.info(hash)!.ready)
    expect((await read(hash, 0, 100, 199)).equals(fake.data.subarray(100, 200))).toBe(true)
  })

  it('usa pouca memória e baixa de novo o que já tinha saído dela', async () => {
    const fake = film(40)
    await start(fake, {}, 4 * PIECE)
    const hash = await engine.add(fake.torrent)
    const all = await read(hash, 0, 0, fake.data.length - 1)
    expect(all.equals(fake.data)).toBe(true)
    expect(engine.memory()).toBeLessThanOrEqual(5 * PIECE)
    const again = await read(hash, 0, 0, 999)
    expect(again.equals(fake.data.subarray(0, 1000))).toBe(true)
  })

  it('baixa primeiro o lugar para onde a pessoa pulou', async () => {
    const fake = film(60)
    const s = await start(fake, { delay: 5 }, 6 * PIECE)
    const hash = await engine.add(fake.torrent)
    const at = 45 * PIECE
    expect((await read(hash, 0, at, at + 10)).equals(fake.data.subarray(at, at + 11))).toBe(true)
    expect(s.asked.filter((p) => p < 45).length).toBeLessThan(12)
  })

  it('um trecho que cruza pedaços chega inteiro, mesmo com pouca memória e o vídeo tocando', async () => {
    const fake = film(20)
    await start(fake, {}, 3 * PIECE)
    const hash = await engine.add(fake.torrent)
    const file = engine.open(hash, 0)!
    const playing = file.createStream({ start: 0, end: fake.data.length - 1 })
    const at = 10 * PIECE - 500
    let got: Buffer | null = null
    file.fetch(at, 2 * PIECE, (b) => (got = b))
    await until(() => !!got)
    playing.close()
    expect(got!.equals(fake.data.subarray(at, at + 2 * PIECE))).toBe(true)
  })

  it('joga fora um pedaço estragado e pede de novo', async () => {
    const fake = film(3)
    await start(fake, { bad: [1] })
    const hash = await engine.add(fake.torrent)
    expect((await read(hash, 0, 0, fake.data.length - 1)).equals(fake.data)).toBe(true)
  })

  it('quem não responde não segura o vídeo se outra pessoa tem o pedaço', async () => {
    const fake = film(3)
    const slow = await seed(fake, { silent: [0, 1, 2] })
    const good = await seed(fake)
    seeders.push(slow, good)
    engine = createTvEngine({ limit: 8 * PIECE, peers: [slow.address], discovery: false, lateMs: 200 })
    const hash = await engine.add(fake.torrent)
    const wait = read(hash, 0, 0, fake.data.length - 1)
    await until(() => slow.asked.length > 0)
    engine.addPeer(good.address)
    expect((await wait).equals(fake.data)).toBe(true)
  })

  it('num pacote, abre só o arquivo pedido', async () => {
    const files = [
      { path: ['Ep 01.mkv'], data: noise(PIECE + 500, 2) },
      { path: ['Legendas', 'Ep 01.srt'], data: noise(300, 3) },
      { path: ['Ep 02.mkv'], data: noise(PIECE, 4) },
    ]
    const fake = makeTorrent(files, PIECE)
    await start(fake)
    const hash = await engine.add(fake.torrent)
    expect(engine.info(hash)!.files.map((f) => [f.name, f.isVideo])).toEqual([
      ['Ep 01.mkv', true],
      ['Legendas/Ep 01.srt', false],
      ['Ep 02.mkv', true],
    ])
    expect((await read(hash, 1, 0, 299)).equals(files[1].data)).toBe(true)
    expect(engine.open(hash, 9)).toBeNull()
  })

  it('um torrent novo tira o anterior', async () => {
    const a = film(2)
    const b = makeTorrent([{ path: ['outro.mp4'], data: noise(PIECE, 9) }], PIECE)
    await start(a)
    const first = await engine.add(a.torrent)
    await engine.add(b.torrent)
    expect(engine.info(first)).toBeNull()
    expect(engine.open(first, 0)).toBeNull()
  })

  it('recusa o que não é torrent', async () => {
    engine = createTvEngine({ limit: PIECE, peers: [], discovery: false })
    await expect(engine.add(Buffer.from('<html>'))).rejects.toThrow()
    await expect(engine.add('magnet:?dn=nada')).rejects.toThrow()
  })
})

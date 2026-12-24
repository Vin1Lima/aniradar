// @vitest-environment node
import type { AddressInfo } from 'node:net'
import http from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeMkv } from '../test/mkv.ts'
import { makeTorrent, noise, seed } from '../test/seeder.ts'
import type { Fake, Seeder } from '../test/seeder.ts'
import { createTvEngine } from './engine.ts'
import type { TvEngine } from './engine.ts'
import { createTvServer } from './server.ts'

const mkv = makeMkv({
  secs: 20,
  weight: 3000,
  tracks: [
    { number: 1, type: 'video', codec: 'V_MPEG4/ISO/AVC' },
    { number: 2, type: 'sub', codec: 'S_TEXT/UTF8', lang: 'por' },
  ],
  lines: [{ track: 2, at: 5, secs: 2, text: 'Bom dia' }],
})
const fake: Fake = makeTorrent(
  [
    { path: ['Filme.mkv'], data: mkv },
    { path: ['Filme.srt'], data: noise(400) },
  ],
  16 * 1024,
)

let engine: TvEngine
let server: http.Server
let seeder: Seeder
let base = ''

beforeEach(async () => {
  seeder = await seed(fake)
  engine = createTvEngine({ limit: 1024 * 1024, peers: [seeder.address], discovery: false })
  server = createTvServer({ engine, idleMs: 150 })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  server.closeAllConnections()
  await new Promise((r) => server.close(r))
  await engine.destroy()
  seeder.close()
})

const APP = { Origin: 'file://' }
const add = () =>
  fetch(`${base}/torrents`, { method: 'POST', headers: { ...APP, 'Content-Type': 'application/x-bittorrent' }, body: new Uint8Array(fake.torrent) })

describe('servidor da TV', () => {
  it('responde como o ajudante do PC', async () => {
    const res = await fetch(`${base}/status`)
    expect(await res.json()).toMatchObject({ ok: true, name: 'aniradar-helper' })
  })

  it('recebe o torrent, mostra o andamento e entrega o vídeo em partes', async () => {
    const { infoHash } = (await (await add()).json()) as { infoHash: string }
    expect(infoHash).toBe(fake.infoHash)
    const info = await (await fetch(`${base}/torrents/${infoHash}`, { headers: APP })).json()
    expect(info).toMatchObject({ ready: true, files: [{ name: 'Filme.mkv' }, { name: 'Filme.srt' }] })
    const part = await fetch(`${base}/stream/${infoHash}/0`, { headers: { Range: 'bytes=100-299' } })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe(`bytes 100-299/${mkv.length}`)
    expect(Buffer.from(await part.arrayBuffer()).equals(mkv.subarray(100, 300))).toBe(true)
    const all = await fetch(`${base}/stream/${infoHash}/0`)
    expect(Buffer.from(await all.arrayBuffer()).equals(mkv)).toBe(true)
  })

  it('um pedido antigo que demorou não tira o torrent pedido depois', async () => {
    let answer: () => void = () => {}
    const site = http.createServer((_, res) => (answer = () => res.end(makeTorrent([{ path: ['Velho.mkv'], data: noise(40_000) }], 16 * 1024).torrent)))
    await new Promise<void>((r) => site.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${(site.address() as AddressInfo).port}/velho.torrent`
    const old = fetch(`${base}/torrents`, { method: 'POST', headers: { ...APP, 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
    await new Promise((r) => setTimeout(r, 50))
    const { infoHash } = (await (await add()).json()) as { infoHash: string }
    answer()
    expect((await old).status).toBe(409)
    expect((await fetch(`${base}/torrents/${infoHash}`, { headers: APP })).status).toBe(200)
    site.close()
  })

  it('entrega as faixas de legenda e as falas', async () => {
    const { infoHash } = (await (await add()).json()) as { infoHash: string }
    await (await fetch(`${base}/stream/${infoHash}/0`)).arrayBuffer()
    const get = async (path: string) => (await fetch(`${base}${path}`, { headers: APP })).json()
    let info = await get(`/subs/${infoHash}/0`)
    for (let i = 0; i < 50 && !info.ready; i++) {
      await new Promise((r) => setTimeout(r, 10))
      info = await get(`/subs/${infoHash}/0`)
    }
    expect(info.subs).toEqual([{ number: 2, codec: 'srt', lang: 'por', forced: false }])
    expect((await get(`/subs/${infoHash}/0/2?at=4`)).cues).toEqual([{ start: 5, end: 7, text: 'Bom dia' }])
  })

  it('só o app manda nele: outra origem é recusada', async () => {
    const evil = { Origin: 'https://exemplo.com' }
    expect((await fetch(`${base}/torrents/${fake.infoHash}`, { headers: evil })).status).toBe(403)
    // uma imagem num site não manda Origin, mas manda de onde veio
    const image = { Referer: 'https://exemplo.com/pagina' }
    expect((await fetch(`${base}/feed?url=http://192.168.0.1/`, { headers: image })).status).toBe(403)
    expect((await fetch(`${base}/torrents`, { method: 'POST', headers: evil, body: 'x' })).status).toBe(403)
    const res = await fetch(`${base}/torrents`, { method: 'OPTIONS', headers: APP })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('aceita o app seja qual for a origem que a TV der a ele', async () => {
    await add()
    for (const Origin of ['file://', 'null', 'app://vistream', undefined]) {
      const res = await fetch(`${base}/torrents/${fake.infoHash}`, { headers: Origin ? { Origin } : {} })
      expect(res.status, String(Origin)).toBe(200)
    }
  })

  it('responde os erros em português', async () => {
    const post = (body: string, type = 'application/json') =>
      fetch(`${base}/torrents`, { method: 'POST', headers: { ...APP, 'Content-Type': type }, body })
    expect((await post('{}')).status).toBe(400)
    expect((await post('{"magnet":"http://x"}')).status).toBe(400)
    expect(await (await post('<html>', 'application/x-bittorrent')).json()).toEqual({ error: 'Não consegui abrir esse torrent.' })
    expect((await fetch(`${base}/stream/${fake.infoHash}/0`)).status).toBe(404)
    await add()
    const bad = await fetch(`${base}/stream/${fake.infoHash}/0`, { headers: { Range: `bytes=${mkv.length}-` } })
    expect(bad.status).toBe(416)
  })

  it('para sozinho quando ninguém consulta', async () => {
    await add()
    await new Promise((r) => setTimeout(r, 400))
    expect(engine.info(fake.infoHash)).toBeNull()
  })

  it('busca um .torrent e um feed por endereço, seguindo o desvio', async () => {
    const site = http.createServer((req, res) => {
      if (req.url === '/a') res.writeHead(302, { Location: '/b' }).end()
      else if (req.url === '/b') res.end(fake.torrent)
      else if (req.url === '/feed') res.end('<rss>é</rss>')
      else res.writeHead(500).end()
    })
    await new Promise<void>((r) => site.listen(0, '127.0.0.1', r))
    const at = `http://127.0.0.1:${(site.address() as AddressInfo).port}`
    const post = (url: string) =>
      fetch(`${base}/torrents`, { method: 'POST', headers: { ...APP, 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
    expect(await (await post(`${at}/a`)).json()).toEqual({ infoHash: fake.infoHash })
    expect((await post(`${at}/x`)).status).toBe(502)
    expect((await post('file:///etc/passwd')).status).toBe(400)
    const feed = await fetch(`${base}/feed?url=${encodeURIComponent(`${at}/feed`)}`, { headers: APP })
    expect(await feed.text()).toBe('<rss>é</rss>')
    site.closeAllConnections()
    site.close()
  })
})

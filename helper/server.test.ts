// @vitest-environment node
import type { AddressInfo } from 'node:net'
import http from 'node:http'
import type { Server } from 'node:http'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHelperServer } from './server.ts'
import type { Engine, TorrentInfo } from './types.ts'

const ORIGIN = 'http://localhost:5173'
const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10'
const MAGNET = `magnet:?xt=urn:btih:${HASH}`
const DATA = Buffer.from('0123456789')

function fakeEngine() {
  const calls = { add: [] as (string | Uint8Array)[], remove: [] as string[] }
  let active: string | null = null
  const engine: Engine = {
    async add(input) {
      calls.add.push(input)
      active = HASH
      return HASH
    },
    info(hash): TorrentInfo | null {
      if (hash !== active) return null
      return {
        infoHash: HASH,
        name: 'Filme',
        ready: true,
        progress: 0.5,
        numPeers: 3,
        downloadSpeed: 1000,
        uploadSpeed: 10,
        files: [{ index: 0, name: 'filme.mp4', length: DATA.length, progress: 0.5, isVideo: true }],
      }
    },
    open(hash, index) {
      if (hash === active && index === 1) {
        // leitura que nunca termina, como a de um torrent que foi removido
        const stuck = new Readable({ read() {} })
        stuck.push(DATA)
        return { name: 'preso.mp4', length: 1000, createStream: () => stuck }
      }
      if (hash !== active || index !== 0) return null
      return {
        name: 'filme.mp4',
        length: DATA.length,
        createStream: (range) => Readable.from([DATA.subarray(range?.start ?? 0, (range?.end ?? DATA.length - 1) + 1)]),
      }
    },
    async remove(hash) {
      calls.remove.push(hash)
      if (active === hash) active = null
    },
    async destroy() {},
  }
  return { engine, calls }
}

let server: Server
let base: string
let fake: ReturnType<typeof fakeEngine>
const fetchBytes = vi.fn<(url: string, max: number) => Promise<Uint8Array>>()

async function start(idleMs?: number) {
  fake = fakeEngine()
  server = createHelperServer({ engine: fake.engine, origins: [ORIGIN], idleMs, fetchBytes })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const post = (body: BodyInit, type = 'application/json', origin: string | null = ORIGIN) =>
  fetch(`${base}/torrents`, {
    method: 'POST',
    body,
    headers: { 'Content-Type': type, ...(origin ? { Origin: origin } : {}) },
  })

const get = (path: string) => fetch(`${base}${path}`, { headers: { Origin: ORIGIN } })

beforeEach(async () => {
  fetchBytes.mockReset()
  await start()
})

afterEach(async () => {
  vi.useRealTimers()
  await new Promise((resolve) => server.close(resolve))
})

describe('acesso', () => {
  it('/status responde', async () => {
    const res = await fetch(`${base}/status`)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true })
  })

  it('recusa Host de fora', async () => {
    // o fetch não deixa trocar o Host; http.request deixa
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = http.request(`${base}/status`, { headers: { Host: 'evil.com' } }, (res) => {
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error', reject)
      req.end()
    })
    expect(status).toBe(403)
  })

  it('recusa Origin fora da lista e POST sem Origin', async () => {
    expect((await fetch(`${base}/status`, { headers: { Origin: 'https://evil.com' } })).status).toBe(403)
    expect((await post(JSON.stringify({ magnet: MAGNET }), 'application/json', null)).status).toBe(403)
    expect(fake.calls.add).toEqual([])
  })

  it('sem Origin não busca feed nem consulta torrent (página de fora usando <img>)', async () => {
    await post(JSON.stringify({ magnet: MAGNET }))
    expect((await fetch(`${base}/feed?url=${encodeURIComponent('http://192.168.0.1/')}`)).status).toBe(403)
    expect((await fetch(`${base}/torrents/${HASH}`)).status).toBe(403)
    expect(fetchBytes).not.toHaveBeenCalled()
    // o <video> não manda Origin: /stream continua liberado
    expect((await fetch(`${base}/stream/${HASH}/0`)).status).toBe(200)
  })

  it('responde ao preflight da origem permitida', async () => {
    const res = await fetch(`${base}/torrents`, { method: 'OPTIONS', headers: { Origin: ORIGIN } })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect(res.headers.get('access-control-allow-private-network')).toBe('true')
    const bad = await fetch(`${base}/torrents`, { method: 'OPTIONS', headers: { Origin: 'https://evil.com' } })
    expect(bad.status).toBe(403)
  })
})

describe('torrents', () => {
  it('adiciona por magnet', async () => {
    const res = await post(JSON.stringify({ magnet: MAGNET }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ infoHash: HASH })
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect(fake.calls.add).toEqual([MAGNET])
  })

  it('recusa magnet inválido e JSON vazio', async () => {
    expect((await post(JSON.stringify({ magnet: 'x' }))).status).toBe(400)
    expect((await post(JSON.stringify({}))).status).toBe(400)
    expect((await post('{')).status).toBe(400)
    expect(fake.calls.add).toEqual([])
  })

  it('baixa o .torrent quando recebe um endereço', async () => {
    fetchBytes.mockResolvedValue(new Uint8Array([1, 2, 3]))
    const res = await post(JSON.stringify({ url: 'https://example.com/a.torrent' }))
    expect(res.status).toBe(200)
    expect(fetchBytes).toHaveBeenCalledWith('https://example.com/a.torrent', 2 * 1024 * 1024)
    expect(Array.from(fake.calls.add[0] as Uint8Array)).toEqual([1, 2, 3])
  })

  it('recusa endereço que não é http', async () => {
    expect((await post(JSON.stringify({ url: 'file:///c:/x.torrent' }))).status).toBe(400)
    expect(fetchBytes).not.toHaveBeenCalled()
  })

  it('aceita os bytes de um .torrent', async () => {
    const res = await post(new Uint8Array([9, 8, 7]), 'application/x-bittorrent')
    expect(res.status).toBe(200)
    expect(Array.from(fake.calls.add[0] as Uint8Array)).toEqual([9, 8, 7])
  })

  it('informa o estado e devolve 404 para hash desconhecido', async () => {
    await post(JSON.stringify({ magnet: MAGNET }))
    const info = await (await get(`/torrents/${HASH}`)).json()
    expect(info).toMatchObject({ infoHash: HASH, ready: true, numPeers: 3 })
    expect((await get(`/torrents/${'f'.repeat(40)}`)).status).toBe(404)
  })

  it('remove', async () => {
    await post(JSON.stringify({ magnet: MAGNET }))
    const res = await fetch(`${base}/torrents/${HASH}`, { method: 'DELETE', headers: { Origin: ORIGIN } })
    expect(res.status).toBe(200)
    expect(fake.calls.remove).toEqual([HASH])
  })
})

describe('stream', () => {
  beforeEach(async () => {
    await post(JSON.stringify({ magnet: MAGNET }))
  })

  it('manda o arquivo inteiro sem Range', async () => {
    const res = await fetch(`${base}/stream/${HASH}/0`)
    expect(res.status).toBe(200)
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-type')).toBe('video/mp4')
    expect(await res.text()).toBe('0123456789')
  })

  it('atende Range com 206', async () => {
    const res = await fetch(`${base}/stream/${HASH}/0`, { headers: { Range: 'bytes=2-5' } })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(res.headers.get('content-length')).toBe('4')
    expect(await res.text()).toBe('2345')
  })

  it('responde 416 para Range inválido e 404 para arquivo que não existe', async () => {
    const bad = await fetch(`${base}/stream/${HASH}/0`, { headers: { Range: 'bytes=50-' } })
    expect(bad.status).toBe(416)
    expect(bad.headers.get('content-range')).toBe('bytes */10')
    expect((await fetch(`${base}/stream/${HASH}/7`)).status).toBe(404)
  })
})

describe('streams abertos', () => {
  async function openStuck() {
    await post(JSON.stringify({ magnet: MAGNET }))
    const res = await fetch(`${base}/stream/${HASH}/1`)
    const reader = res.body!.getReader()
    expect((await reader.read()).value?.byteLength).toBe(DATA.length)
    // termina (done) ou falha: o que não pode é ficar esperando para sempre
    const ended = reader.read().then(
      () => 'fechou',
      () => 'fechou',
    )
    const timeout = new Promise((resolve) => setTimeout(() => resolve('preso'), 1500))
    return () => Promise.race([ended, timeout])
  }

  it('remover o torrent fecha as conexões de vídeo abertas', async () => {
    const outcome = await openStuck()
    await fetch(`${base}/torrents/${HASH}`, { method: 'DELETE', headers: { Origin: ORIGIN } })
    expect(await outcome()).toBe('fechou')
  })

  it('abrir outro torrent fecha as conexões do anterior', async () => {
    const outcome = await openStuck()
    await post(JSON.stringify({ magnet: MAGNET }))
    expect(await outcome()).toBe('fechou')
  })
})

describe('feed', () => {
  it('devolve o texto do endereço', async () => {
    fetchBytes.mockResolvedValue(new TextEncoder().encode('<rss>ação</rss>'))
    const res = await get(`/feed?url=${encodeURIComponent('https://example.com/rss')}`)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('<rss>ação</rss>')
    expect(fetchBytes).toHaveBeenCalledWith('https://example.com/rss', 5 * 1024 * 1024)
  })

  it('recusa endereço que não é http', async () => {
    const res = await get(`/feed?url=${encodeURIComponent('file:///etc/passwd')}`)
    expect(res.status).toBe(400)
    expect((await get('/feed')).status).toBe(400)
    expect(fetchBytes).not.toHaveBeenCalled()
  })
})

describe('parada automática', () => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  it('remove o torrent depois do tempo sem consultas', async () => {
    await new Promise((resolve) => server.close(resolve))
    await start(120)
    await post(JSON.stringify({ magnet: MAGNET }))
    await wait(250)
    expect(fake.calls.remove).toEqual([HASH])
  })

  it('consultas adiam a parada', async () => {
    await new Promise((resolve) => server.close(resolve))
    await start(300)
    await post(JSON.stringify({ magnet: MAGNET }))
    for (let i = 0; i < 4; i++) {
      await wait(120)
      await get(`/torrents/${HASH}`)
    }
    expect(fake.calls.remove).toEqual([])
    await wait(450)
    expect(fake.calls.remove).toEqual([HASH])
  })
})

describe('feed com identificação', () => {
  it('repassa como o app pediu para se apresentar ao site', async () => {
    fetchBytes.mockResolvedValue(new TextEncoder().encode('ok'))
    const res = await get(`/feed?url=${encodeURIComponent('https://www.blogger.com/video.g?token=abc')}&ua=ViStream`)
    expect(res.status).toBe(200)
    expect(fetchBytes).toHaveBeenCalledWith('https://www.blogger.com/video.g?token=abc', 5 * 1024 * 1024, 'ViStream')
  })

  it('recusa identificação com quebra de linha (viraria outro cabeçalho)', async () => {
    const res = await get(`/feed?url=${encodeURIComponent('https://example.com/')}&ua=${encodeURIComponent('a\r\nX-Outro: 1')}`)
    expect(res.status).toBe(400)
    expect(fetchBytes).not.toHaveBeenCalled()
  })
})

describe('feed dizendo de que página veio', () => {
  it('repassa a página de origem junto com a identificação', async () => {
    fetchBytes.mockResolvedValue(new TextEncoder().encode('[]'))
    const res = await get(`/feed?url=${encodeURIComponent('https://ads.test/?url=x')}&ua=ViStream&ref=${encodeURIComponent('https://site.test/')}`)
    expect(res.status).toBe(200)
    expect(fetchBytes).toHaveBeenCalledWith('https://ads.test/?url=x', 5 * 1024 * 1024, 'ViStream', 'https://site.test/')
  })

  it('recusa origem que não é endereço http', async () => {
    expect((await get(`/feed?url=${encodeURIComponent('https://ads.test/')}&ref=${encodeURIComponent('javascript:alert(1)')}`)).status).toBe(400)
  })
})

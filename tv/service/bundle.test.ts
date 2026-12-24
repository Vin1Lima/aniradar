// @vitest-environment node
// O arquivo que vai para a TV, rodando num Node sem o que o Node 4.4 não tem.
// VISTREAM_NODE4=<node.exe 4.4.3 do nodejs.org> roda também no de verdade: a imitação já deixou passar um erro.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { parse } from 'acorn'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildService } from '../../scripts/tv-service.mjs'
import { makeMkv } from '../test/mkv.ts'
import { makeTorrent, noise, seed } from '../test/seeder.ts'

const AGE = `
for (const m of ['http', 'https', 'net', 'tls', 'dgram', 'dns', 'zlib', 'crypto', 'stream', 'url', 'util', 'tty', 'fs', 'assert', 'querystring']) require(m);
for (const [o, names] of [
  [Array.prototype, ['includes', 'flat', 'flatMap', 'at', 'findLast', 'toSorted']],
  [String.prototype, ['padStart', 'padEnd', 'matchAll', 'replaceAll', 'trimStart', 'trimEnd', 'at']],
  [Object, ['values', 'entries', 'fromEntries', 'getOwnPropertyDescriptors']],
  [Promise.prototype, ['finally']], [Promise, ['allSettled', 'any']],
  [globalThis, ['Reflect', 'URL', 'URLSearchParams', 'TextDecoder', 'TextEncoder', 'AbortController', 'fetch', 'queueMicrotask', 'structuredClone']],
]) for (const n of names) delete o[n];
// o próprio Node usa Buffer.alloc por dentro: só o serviço recebe o Buffer de antigamente
function Old(v, enc) { return typeof v === 'number' ? Real.alloc(v) : Real.from(v, enc); }
const Real = Buffer;
Old.prototype = Real.prototype;
Old.isBuffer = Real.isBuffer; Old.concat = Real.concat; Old.byteLength = Real.byteLength; Old.isEncoding = Real.isEncoding;
// no Node 4.4 o Buffer.from é o do Uint8Array, e só de leitura: atribuir outro por cima não faz nada
Object.setPrototypeOf(Old, Object.defineProperty({}, 'from', { value: Uint8Array.from }));
// na TV o serviço não tem terminal: abrir a saída de texto dá erro
for (const n of ['stdout', 'stderr', 'stdin']) Object.defineProperty(process, n, { configurable: true, get() { throw new Error('Implement me. Unknown stream file type!'); } });
module.exports = (file) => {
  const code = require('fs').readFileSync(file, 'utf8');
  const get = (id) => (id === 'buffer' ? { Buffer: Old, SlowBuffer: Old, kMaxLength: 0x3fffffff } : require(id));
  const exports = {};
  new Function('exports', 'require', 'module', 'Buffer', code)(exports, get, { exports }, Old);
  return exports;
};
`
const REAL = process.env.VISTREAM_NODE4
let dir: string
let code = ''
let nextPort = 20000 + (process.pid % 30000)

interface Run {
  at: string
  output: () => string
  child: ChildProcess
}

/** Liga o serviço em outro programa e espera ele responder alguma coisa. */
async function launch(real: boolean, change = (c: string) => c): Promise<Run> {
  const port = nextPort++
  const file = path.join(dir, `service${port}.js`)
  // a porta de verdade pode estar em uso pelo ajudante do PC
  fs.writeFileSync(file, change(code.replace(/\b8787\b/g, String(port))))
  const load = real ? `require(${JSON.stringify(file)})` : `require('./idade.js')(${JSON.stringify(file)})`
  fs.writeFileSync(path.join(dir, `liga${port}.js`), `${load}.onStart()`)
  const args = [path.join(dir, `liga${port}.js`)]
  const child = real ? spawn(REAL!, args, { stdio: 'pipe' }) : spawn(process.execPath, ['--no-deprecation', ...args], { stdio: 'pipe' })
  let output = ''
  child.stderr!.on('data', (d: Buffer) => (output += d))
  const at = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${at}/status`)
      return { at, child, output: () => output }
    } catch {
      await new Promise((r) => setTimeout(r, 50))
    }
  }
  child.kill()
  throw new Error(`o serviço não ligou: ${output}`)
}

beforeAll(async () => {
  code = await buildService()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vistream-tv-'))
  fs.writeFileSync(path.join(dir, 'idade.js'), AGE)
}, 60_000)

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

it('é um arquivo só, em JavaScript antigo', () => {
  expect(() => parse(code, { ecmaVersion: 5 })).not.toThrow()
  expect(code).not.toMatch(/require\("\.|require\("node:/)
})

describe.each([['imitação do Node 4', false], ...(REAL ? [['Node 4 de verdade', true] as const] : [])] as [string, boolean][])('%s', (_name, real) => {
  const headers = { Origin: 'file://' }

  it('liga, acha quem tem o vídeo por um tracker e entrega o trecho pedido', async () => {
    const run = await launch(real)
    const fake = makeTorrent([{ path: ['a.mkv'], data: noise(600_000) }], 65536)
    const seeder = await seed(fake)
    const [ip, peerPort] = seeder.address.split(':')
    const peers = Buffer.from([...ip.split('.').map(Number), Number(peerPort) >> 8, Number(peerPort) & 255])
    const tracker = http.createServer((_req, res) =>
      res.end(Buffer.concat([Buffer.from('d8:completei1e10:incompletei0e8:intervali60e5:peers6:'), peers, Buffer.from('e')])),
    )
    await new Promise<void>((r) => tracker.listen(0, '127.0.0.1', r))
    try {
      expect((await fetch(`${run.at}/status`)).status).toBe(200)
      const announce = `http://127.0.0.1:${(tracker.address() as AddressInfo).port}/announce`
      const magnet = `magnet:?xt=urn:btih:${fake.infoHash}&tr=${encodeURIComponent(announce)}`
      const added = await fetch(`${run.at}/torrents`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ magnet }),
      })
      expect(await added.json()).toEqual({ infoHash: fake.infoHash })
      const info = async () => (await fetch(`${run.at}/torrents/${fake.infoHash}`, { headers })).json()
      await expect.poll(async () => (await info()).ready, { timeout: 8000 }).toBe(true)
      const res = await fetch(`${run.at}/stream/${fake.infoHash}/0`, { headers: { Range: 'bytes=70000-300000' } })
      expect(res.status).toBe(206)
      expect(Buffer.from(await res.arrayBuffer()).equals(fake.data.subarray(70000, 300001))).toBe(true)
      expect((await fetch(`${run.at}/torrents/${fake.infoHash}`, { method: 'DELETE', headers })).status).toBe(200)
      expect(run.output()).toBe('')
    } finally {
      run.child.kill()
      seeder.close()
      tracker.close()
    }
  }, 20_000)

  it('aceita um .torrent e lê as legendas de um MKV', async () => {
    const run = await launch(real)
    const mkv = makeMkv({ secs: 4, tracks: [{ number: 1, type: 'video', codec: 'V_MPEG4/ISO/AVC' }], lines: [] })
    const { torrent, infoHash } = makeTorrent([{ path: ['a.mkv'], data: mkv }], 16384)
    try {
      const res = await fetch(`${run.at}/torrents`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/x-bittorrent' },
        body: new Uint8Array(torrent),
      })
      expect(await res.json()).toEqual({ infoHash })
      expect((await fetch(`${run.at}/subs/${infoHash}/0`, { headers })).status).toBe(200)
      // tempo para os trackers e o DHT começarem: é onde as bibliotecas antigas mais usam funções do Node
      await new Promise((r) => setTimeout(r, 1500))
      expect(run.output()).toBe('')
    } finally {
      run.child.kill()
    }
  }, 20_000)

  // só com o Node antigo e internet: é a lista de certificados dele que é velha
  it.runIf(real)('abre um site com certificado que o Node antigo não conhece', async () => {
    const run = await launch(real)
    const res = await fetch(`${run.at}/feed?url=${encodeURIComponent('https://letsencrypt.org/robots.txt')}`, { headers })
    run.child.kill()
    expect(res.status).toBe(200)
  }, 20_000)

  it('se quebrar ao carregar, responde com o motivo em vez de ficar mudo', async () => {
    const run = await launch(real, (c) => c.replace('(function (exports) {', '(function (exports) { throw new Error("biblioteca com defeito");'))
    const res = await fetch(`${run.at}/status`)
    run.child.kill()
    expect(res.status).toBe(500)
    expect((await res.json()).error).toMatch(/Node v.*biblioteca com defeito/)
  })
})

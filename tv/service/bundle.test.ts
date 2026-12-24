// @vitest-environment node
// O arquivo que vai para a TV, rodando num Node sem o que o Node 4.4 não tem.
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parse } from 'acorn'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { buildService } from '../../scripts/tv-service.mjs'
import { makeMkv } from '../test/mkv.ts'
import { makeTorrent } from '../test/seeder.ts'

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
Old.from = Uint8Array.from;
module.exports = (file) => {
  const code = require('fs').readFileSync(file, 'utf8');
  const get = (id) => (id === 'buffer' ? { Buffer: Old, SlowBuffer: Old, kMaxLength: 0x3fffffff } : require(id));
  const exports = {};
  new Function('exports', 'require', 'module', 'Buffer', code)(exports, get, { exports }, Old);
  return exports;
};
`
let dir: string
let child: ChildProcess
let code = ''
let output = ''
const PORT = 20000 + (process.pid % 30000)

beforeAll(async () => {
  code = await buildService()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vistream-tv-'))
  fs.writeFileSync(path.join(dir, 'idade.js'), AGE)
  // a porta de verdade pode estar em uso pelo ajudante do PC
  fs.writeFileSync(path.join(dir, 'service.js'), code.replace(/\b8787\b/g, String(PORT)))
  fs.writeFileSync(path.join(dir, 'liga.js'), `require('./idade.js')(${JSON.stringify(path.join(dir, 'service.js'))}).onStart()`)
  child = spawn(process.execPath, ['--no-deprecation', path.join(dir, 'liga.js')], { stdio: 'pipe' })
  child.stderr!.on('data', (d: Buffer) => (output += d))
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/status`)).ok) return
    } catch {
      await new Promise((r) => setTimeout(r, 50))
    }
  }
  throw new Error(`o serviço não ligou: ${output}`)
}, 60_000)

afterAll(() => {
  child?.kill()
  fs.rmSync(dir, { recursive: true, force: true })
})

it('é um arquivo só, em JavaScript antigo', () => {
  expect(() => parse(code, { ecmaVersion: 5 })).not.toThrow()
  expect(code).not.toMatch(/require\("\.|require\("node:/)
})

it('liga e aceita um torrent, sem erros', async () => {
  const mkv = makeMkv({ secs: 4, tracks: [{ number: 1, type: 'video', codec: 'V_MPEG4/ISO/AVC' }], lines: [] })
  const { torrent, infoHash } = makeTorrent([{ path: ['a.mkv'], data: mkv }], 16384)
  const headers = { Origin: 'file://', 'Content-Type': 'application/x-bittorrent' }
  const at = `http://127.0.0.1:${PORT}`
  const res = await fetch(`${at}/torrents`, { method: 'POST', headers, body: new Uint8Array(torrent) })
  expect(await res.json()).toEqual({ infoHash })
  const info = await (await fetch(`${at}/torrents/${infoHash}`, { headers })).json()
  expect(info).toMatchObject({ ready: true, files: [{ name: 'a.mkv', isVideo: true }] })
  // tempo para os trackers e o DHT começarem: é onde as bibliotecas antigas mais usam funções do Node
  await new Promise((r) => setTimeout(r, 1500))
  expect((await fetch(`${at}/torrents/${infoHash}`, { method: 'DELETE', headers })).status).toBe(200)
  expect(output).toBe('')
})

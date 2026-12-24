// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeIdb } from './fakeIdb'
import { sha256 } from './sha256'
import { findUpdate, installUpdate } from './update'

const KEY = 'vistream:tv-update'
const node = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const JS = 'console.log("ação")'
const CSS = 'body{}'
const file = (text: string, ext: string) => ({ name: `app-${node(text).slice(0, 16)}.${ext}`, size: Buffer.byteLength(text), sha256: node(text) })

let site: Record<string, string>
let idb: ReturnType<typeof fakeIdb>
const publish = (o: object = {}) => {
  const js = file(JS, 'js')
  const css = file(CSS, 'css')
  site = { 'update.json': JSON.stringify({ version: '0.9.0', shell: 'casca', js, css, ...o }), [js.name]: JS, [css.name]: CSS }
}
const saved = () => JSON.parse(localStorage.getItem(KEY)!)

beforeEach(() => {
  localStorage.clear()
  idb = fakeIdb()
  vi.stubGlobal('indexedDB', idb.indexedDB)
  window.vistreamTv = { version: '0.8.10', shell: 'casca', blocked: false, ok: () => {} }
  publish()
  vi.stubGlobal('fetch', async (url: string) => {
    const body = site[new URL(url).pathname.split('/').pop()!]
    return body === undefined ? new Response('', { status: 404 }) : new Response(body)
  })
})
afterEach(() => {
  delete window.vistreamTv
  vi.unstubAllGlobals()
})

it('a impressão digital é igual à do Node, de vazio a vários blocos', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000, 70_001]) {
    const b = new Uint8Array(n).map((_, i) => (i * 31 + n) & 255)
    expect(sha256(b), String(n)).toBe(node(b))
  }
})

it('só avisa quando a do site é mais nova', async () => {
  expect(await findUpdate()).toMatchObject({ version: '0.9.0', byPc: false })
  publish({ version: '0.8.10' })
  expect(await findUpdate()).toBeNull()
  publish({ version: '0.8.9' })
  expect(await findUpdate()).toBeNull()
})

it('fora da TV instalada não procura nada', async () => {
  delete window.vistreamTv
  expect(await findUpdate()).toBeNull()
})

it('mudou o serviço de torrent, ou a TV não deixa trocar as telas: é pelo PC', async () => {
  publish({ shell: 'outra' })
  expect(await findUpdate()).toMatchObject({ byPc: true })
  publish()
  window.vistreamTv!.blocked = true
  expect(await findUpdate()).toMatchObject({ byPc: true })
})

it('a versão que não abriu nesta TV não é oferecida de novo', async () => {
  localStorage.setItem(KEY, '{"bad":"0.9.0"}')
  expect(await findUpdate()).toBeNull()
})

it('aviso estragado ou com caminho estranho é recusado', async () => {
  publish({ js: { ...file(JS, 'js'), name: '../../outro.js' } })
  await expect(findUpdate()).rejects.toThrow()
  site['update.json'] = '<html>'
  await expect(findUpdate()).rejects.toThrow()
})

it('baixa, confere, guarda e marca para abrir, mantendo a que está aberta como reserva', async () => {
  const open = { version: '0.8.10', shell: 'casca', tries: 0 }
  localStorage.setItem(KEY, JSON.stringify({ now: open, before: { version: '0.8.9', shell: 'casca', tries: 0 } }))
  idb.data.set('0.8.9', {}).set('0.8.10', {})
  await installUpdate((await findUpdate())!)
  expect(saved()).toEqual({ now: { version: '0.9.0', shell: 'casca', tries: 0 }, before: open })
  expect([...idb.data.keys()]).toEqual(['0.8.10', '0.9.0'])
  expect(idb.data.get('0.9.0')).toEqual({ js: JS, css: CSS })
})

it('arquivo diferente do publicado não entra', async () => {
  const update = (await findUpdate())!
  site[update.js.name] = JS.replace('log', 'lag')
  await expect(installUpdate(update)).rejects.toThrow('O download não terminou')
  expect(localStorage.getItem(KEY)).toBeNull()
  expect(idb.data.size).toBe(0)
})

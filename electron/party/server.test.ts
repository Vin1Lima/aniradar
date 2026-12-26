// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Door } from './door'
import { createPartyServer } from './server'
import type { PartyServer } from './server'

let dir: string
let party: PartyServer
let base: string
let snapshot: Record<string, unknown>
let door: Door

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'party-sala-'))
  await writeFile(path.join(dir, 'init.mp4'), 'inicio')
  snapshot = { title: 'Sintel' }
  door = new Door()
  const asked = door.ask('amigos', Date.now())
  if (typeof asked === 'object') door.answer(asked.wait, true)
  party = createPartyServer({
    door,
    pages: { '/': { type: 'text/html; charset=utf-8', body: '<h1>sala</h1>' } },
    snapshot: () => snapshot,
    file: (run, name) => (run === 1 && name === 'init.mp4' ? path.join(dir, name) : null),
  })
  await new Promise<void>((ok) => party.server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${(party.server.address() as AddressInfo).port}`
})
afterEach(async () => {
  party.close()
  await rm(dir, { recursive: true, force: true })
})

const state = (v: number | string, id = 'pessoa001') => fetch(`${base}/estado?v=${v}&id=${id}&g=amigos`).then((r) => r.json())

it('entrega a página e o vídeo, com ou sem o prefixo do Discord', async () => {
  expect(await (await fetch(`${base}/`)).text()).toBe('<h1>sala</h1>')
  expect(await (await fetch(`${base}/.proxy/v/1/init.mp4?g=amigos`)).text()).toBe('inicio')
})

it('o resto não existe, e nada pode ser enviado', async () => {
  for (const p of ['/v/1/lista0.m4s', '/v/2/init.mp4', '/v/1/..%2f..%2fx', '/main.mjs', '/v/abc/init.mp4']) {
    expect((await fetch(`${base}${p}?g=amigos`)).status, p).toBe(404)
  }
  expect((await fetch(`${base}/estado`, { method: 'POST', body: '{}' })).status).toBe(405)
})

it('responde já para quem está atrasado e segura quem está em dia até algo mudar', async () => {
  const first = await state('')
  expect(first).toMatchObject({ title: 'Sintel', v: expect.any(Number), now: expect.any(Number) })
  const done = vi.fn()
  const next = state(first.v).then((s) => (done(), s))
  await new Promise((ok) => setTimeout(ok, 80))
  expect(done).not.toHaveBeenCalled()
  snapshot = { title: 'Outro' }
  party.changed()
  expect(await next).toMatchObject({ title: 'Outro' })
})

it('conta as pessoas, e não as abas que já fecharam', async () => {
  await state('', 'pessoa001')
  await state('', 'pessoa002')
  await state('', 'pessoa002')
  await state('', '<script>')
  expect(party.viewers(Date.now())).toBe(2)
  expect(party.viewers(Date.now() + 60_000)).toBe(0)
})

it('diz a hora daqui, para cada um acertar o relógio', async () => {
  const { now } = await fetch(`${base}/hora`).then((r) => r.json())
  expect(Math.abs(now - Date.now())).toBeLessThan(1000)
})

it('quem não foi aceito não recebe nem o nome do filme nem o vídeo', async () => {
  const ask = () => fetch(`${base}/estado?v=&id=estranho1&g=outro-grupo`).then((r) => r.json())
  const first = await ask()
  expect(first).toEqual({ wait: expect.any(Number) })
  expect(party.viewers(Date.now())).toBe(0)
  for (const g of ['?g=outro-grupo', '', '?g=']) expect((await fetch(`${base}/v/1/init.mp4${g}`)).status, g).toBe(403)

  door.answer(first.wait, false)
  expect(await ask()).toEqual({ refused: true })
  expect(await fetch(`${base}/estado?v=&id=estranho1`).then((r) => r.json())).toEqual({ refused: true })
})

it('quem abre pelo link assiste sem pedir, e cada convidado conta como uma pessoa', async () => {
  for (const id of ['convidado1', 'convidado2']) {
    expect(await fetch(`${base}/estado?v=&id=${id}&g=${door.key}`).then((r) => r.json())).toMatchObject({ title: 'Sintel' })
  }
  expect(await (await fetch(`${base}/v/1/init.mp4?g=${door.key}`)).text()).toBe('inicio')
  expect(party.viewers(Date.now())).toBe(2)
})

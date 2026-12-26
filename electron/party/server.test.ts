// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPartyServer } from './server'
import type { PartyServer } from './server'

let dir: string
let party: PartyServer
let base: string
let snapshot: Record<string, unknown>

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'party-sala-'))
  await writeFile(path.join(dir, 'init.mp4'), 'inicio')
  snapshot = { title: 'Sintel' }
  party = createPartyServer({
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

const state = (v: number | string, id = 'pessoa001') => fetch(`${base}/estado?v=${v}&id=${id}`).then((r) => r.json())

it('entrega a página e o vídeo, com ou sem o prefixo do Discord', async () => {
  expect(await (await fetch(`${base}/`)).text()).toBe('<h1>sala</h1>')
  expect(await (await fetch(`${base}/.proxy/v/1/init.mp4`)).text()).toBe('inicio')
})

it('o resto não existe, e nada pode ser enviado', async () => {
  for (const p of ['/v/1/lista0.m4s', '/v/2/init.mp4', '/v/1/..%2f..%2fx', '/main.mjs', '/v/abc/init.mp4']) {
    expect((await fetch(base + p)).status, p).toBe(404)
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

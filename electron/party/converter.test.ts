// @vitest-environment node
import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Converter } from './converter'
import { ENCODERS } from './encoder'

const SOURCE = { url: 'http://x/v', aid: 1, sid: 'no' as const }
let dir: string
let procs: { proc: EventEmitter & { kill: ReturnType<typeof vi.fn> }; args: string[]; cwd: string }[]
let sent: unknown[][]
let conv: Converter

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'party-teste-'))
  procs = []
  sent = []
  conv = new Converter({
    dir,
    encoders: [ENCODERS[0], ENCODERS[3]],
    spawn: (_file, args, cwd) => {
      const proc = Object.assign(new EventEmitter(), { exitCode: null, kill: vi.fn(() => proc.emit('exit', 1)) })
      procs.push({ proc, args, cwd })
      return proc as unknown as ChildProcess
    },
    send: (_pipe, command) => void sent.push(command),
  })
})
afterEach(async () => {
  conv.stop()
  // o conversor pode estar apagando a mesma pasta
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

/** o mpv de mentira gravou [count] pedaços de 2 s */
async function wrote(count: number, end = false) {
  const { cwd } = procs.at(-1)!
  const lines = Array.from({ length: count }, (_, i) => `#EXTINF:2.000000,\nlista${i}.m4s\n`).join('')
  for (let i = 0; i < count; i++) await writeFile(path.join(cwd, `lista${i}.m4s`), 'x')
  await writeFile(path.join(cwd, 'lista.m3u8'), `#EXTM3U\n${lines}${end ? '#EXT-X-ENDLIST\n' : ''}`)
}

it('começa no ponto pedido e mostra os pedaços conforme ficam prontos', async () => {
  await conv.start('mpv.exe', SOURCE, 100)
  expect(procs[0].args).toContain('--start=100')
  expect(conv.run).toMatchObject({ start: 100, segments: [], done: false })
  await wrote(3)
  await conv.tick(100)
  expect(conv.run!.segments).toHaveLength(3)
  expect(conv.run!.segments[0]).toEqual({ n: 0, from: 100, to: 102 })
})

it('para de converter quando está bem à frente, e volta quando quem assiste se aproxima', async () => {
  await conv.start('mpv.exe', SOURCE, 0)
  await wrote(46) // 92 s
  await conv.tick(0)
  expect(sent).toEqual([['set_property', 'pause', true]])
  await conv.tick(10)
  expect(sent).toHaveLength(1)
  await conv.tick(35)
  expect(sent.at(-1)).toEqual(['set_property', 'pause', false])
})

it('apaga o que ficou muito para trás', async () => {
  await conv.start('mpv.exe', SOURCE, 0)
  await wrote(200)
  await conv.tick(350)
  expect(conv.run!.segments[0].n).toBe(25)
  await vi.waitFor(() => expect(existsSync(path.join(procs[0].cwd, 'lista24.m4s'))).toBe(false))
  expect(existsSync(path.join(procs[0].cwd, 'lista25.m4s'))).toBe(true)
})

it('outro trecho encerra o anterior e apaga a pasta dele', async () => {
  await conv.start('mpv.exe', SOURCE, 0)
  await wrote(2)
  const first = { id: conv.run!.id, cwd: procs[0].cwd }
  await conv.start('mpv.exe', SOURCE, 500)
  expect(procs[0].proc.kill).toHaveBeenCalled()
  expect(conv.run!.id).not.toBe(first.id)
  expect(conv.run!.segments).toEqual([])
  await vi.waitFor(() => expect(existsSync(first.cwd)).toBe(false))
})

it('a placa recusou antes do primeiro pedaço: tenta a próxima saída, no mesmo ponto', async () => {
  await conv.start('mpv.exe', SOURCE, 40)
  procs[0].proc.emit('exit', 2)
  await vi.waitFor(() => expect(procs).toHaveLength(2))
  expect(procs[1].args).toEqual(expect.arrayContaining(['--ovc=libsvtav1', '--start=40']))
  // a que falhou não é tentada de novo no próximo trecho
  await conv.start('mpv.exe', SOURCE, 80)
  expect(procs[2].args).toContain('--ovc=libsvtav1')
  procs[2].proc.emit('exit', 2)
  await vi.waitFor(() => expect(conv.failed).toBe(true))
  expect(procs).toHaveLength(3)
})

it('caiu no meio: continua de onde quem assiste está; chegou ao fim: não recomeça', async () => {
  await conv.start('mpv.exe', SOURCE, 0)
  await wrote(5)
  await conv.tick(6)
  procs[0].proc.emit('exit', 1)
  await vi.waitFor(() => expect(procs).toHaveLength(2))
  expect(procs[1].args).toContain('--start=6')

  await wrote(4, true)
  procs[1].proc.emit('exit', 0)
  await vi.waitFor(() => expect(conv.run!.done).toBe(true))
  expect(procs).toHaveLength(2)
  expect(conv.failed).toBe(false)
})

it('só entrega arquivo do trecho atual', async () => {
  await conv.start('mpv.exe', SOURCE, 0)
  const { id } = conv.run!
  expect(conv.file(id, 'init.mp4')).toBe(path.join(procs[0].cwd, 'init.mp4'))
  expect(conv.file(id, 'lista7.m4s')).toBe(path.join(procs[0].cwd, 'lista7.m4s'))
  expect(conv.file(id, '..\\segredo')).toBeNull()
  expect(conv.file(id, 'lista.m3u8')).toBeNull()
  expect(conv.file(id + 1, 'init.mp4')).toBeNull()
})

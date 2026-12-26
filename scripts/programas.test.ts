// @vitest-environment node
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PROGRAMS, prepare } from './programas.mjs'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
let dir: string
beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), 'programas-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const at = (name: string) => path.join(dir, 'saida', name)
const direct = { file: 'x.exe', sha256: sha('bom'), url: 'https://exemplo.com/x.exe', installed: [] as string[] }
const packed = { ...direct, setup: { sha256: sha('instalador') } }

it('baixa quando não tem, e na segunda vez não baixa de novo', async () => {
  const download = vi.fn(async () => Buffer.from('bom'))
  await prepare(direct, path.join(dir, 'saida'), { download })
  expect(readFileSync(at('x.exe'), 'utf8')).toBe('bom')
  await prepare(direct, path.join(dir, 'saida'), { download })
  expect(download).toHaveBeenCalledTimes(1)
})

it('aproveita o que já está instalado, só se for idêntico', async () => {
  const installed = [path.join(dir, 'outro.exe'), path.join(dir, 'igual.exe')]
  writeFileSync(installed[0], 'versão velha')
  writeFileSync(installed[1], 'bom')
  const download = vi.fn(async () => Buffer.from('bom'))
  await prepare({ ...direct, installed }, path.join(dir, 'saida'), { download })
  expect(readFileSync(at('x.exe'), 'utf8')).toBe('bom')
  expect(download).not.toHaveBeenCalled()
})

it('recusa um arquivo diferente do conferido, sem deixar nada no lugar', async () => {
  await expect(prepare(direct, path.join(dir, 'saida'), { download: async () => Buffer.from('trocado') })).rejects.toThrow(/x\.exe/)
  expect(existsSync(at('x.exe'))).toBe(false)
})

it('dentro de um instalador: confere o instalador antes de abrir e o programa depois', async () => {
  const unpack = vi.fn(async (_setup: string, to: string) => {
    mkdirSync(to, { recursive: true })
    writeFileSync(path.join(to, 'x.exe'), 'bom')
  })
  await expect(prepare(packed, path.join(dir, 'saida'), { download: async () => Buffer.from('trocado'), unpack })).rejects.toThrow()
  expect(unpack).not.toHaveBeenCalled()
  await prepare(packed, path.join(dir, 'saida'), { download: async () => Buffer.from('instalador'), unpack })
  expect(readFileSync(at('x.exe'), 'utf8')).toBe('bom')
})

it('o instalador do app leva os dois programas e as licenças', () => {
  const { build } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(build.win.extraResources).toContainEqual({ from: 'programas', to: 'programas', filter: PROGRAMS.map((p) => p.file) })
  expect(build.win.extraResources).toContainEqual({ from: 'licencas', to: 'licencas' })
  expect(PROGRAMS.map((p) => p.file)).toEqual(['mpv.exe', 'cloudflared.exe'])
  // sem isto o electron-builder só avisa que a pasta não existe, e sai um instalador sem player
  expect(readFileSync('.github/workflows/release.yml', 'utf8')).toMatch(/node scripts\/programas\.mjs[\s\S]*electron-builder --win/)
})

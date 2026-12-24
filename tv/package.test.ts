// @vitest-environment node
// O pacote que vai para a TV: completo, em JavaScript de 2015 e com o config.xml que ela aceita.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parse } from 'acorn'
import unzipper from 'unzipper'
import { beforeAll, expect, it } from 'vitest'
import { buildTv, webFiles, zip } from '../scripts/tv.mjs'
import type { BuiltTv } from '../scripts/tv.mjs'

let files: Record<string, string | Uint8Array>
let version: string
let built: BuiltTv
const text = (name: string) => Buffer.from(files[name]).toString('utf8')

beforeAll(async () => {
  built = await buildTv()
  ;({ files, version } = built)
}, 120_000)

it('leva tudo o que a página e o config.xml pedem', () => {
  const asked = [
    ...[...text('index.html').matchAll(/(?:src|href)="([^"$]+)"/g)].map((m) => m[1]),
    ...[...text('start.js').matchAll(/(?:src|href) = '([^']+)'/g)].map((m) => m[1]),
    ...[...text('config.xml').matchAll(/src="([^"]+)"/g)].map((m) => m[1]),
    ...[...text('app.css').matchAll(/url\(["']?([^"')]+)/g)].map((m) => m[1].replace('./', '')),
  ].filter((name) => !name.startsWith('data:'))
  expect(asked.length).toBeGreaterThan(6)
  for (const name of asked) expect(Object.keys(files)).toContain(name)
})

it('o JavaScript é todo de 2015: a TV de 2017 lê', () => {
  for (const name of ['start.js', 'app.js', 'service.js']) {
    expect(() => parse(text(name), { ecmaVersion: 5 }), name).not.toThrow()
    expect(text(name), name).not.toMatch(/\(\?<[=!]/)
  }
})

it('o CSS não usa nada que a TV de 2017 ignore', () => {
  const css = text('app.css').replace(/\/\*[\s\S]*?\*\//g, '')
  expect(css).not.toMatch(/var\(|:focus-visible|\b(inset|gap|aspect-ratio)\s*:|display:\s*(inline-)?grid|\b(min|max|clamp)\(|:(is|where|has)\(/)
})

it('o React vai no modo de produção', () => {
  expect(text('app.js')).not.toContain('Download the React DevTools')
})

it('a versão e os nomes do config.xml batem com o app', () => {
  const xml = text('config.xml')
  expect(xml).toContain(`version="${version}" viewmodes`)
  expect(xml).toContain('package="ViStreamTV"')
  expect(text('app.js')).toContain(/<tizen:service id="([^"]+)"/.exec(xml)![1])
})

it('o centro da caixa do vídeo fica fora da tela: a TV desenha uma bolinha branca ali', () => {
  const box = /object#tv-video\s*\{([^}]*)\}/.exec(text('app.css'))?.[1] ?? ''
  const size = (name: string) => Number(new RegExp(`(?:^|[;\\s])${name}:\\s*(\\d+)px`).exec(box)?.[1] ?? 0)
  // 100 de folga: a bolinha tem uns 30 de largura
  expect(size('width') / 2).toBeGreaterThanOrEqual(1920 + 100)
  expect(size('height') / 2).toBeGreaterThanOrEqual(1080 + 100)
})

it('o start.js sabe a versão e a impressão digital do pacote', () => {
  expect(text('start.js')).toContain(`VERSION = '${version}'`)
  expect(text('start.js')).toContain(`SHELL = '${built.shell}'`)
  expect(built.shell).toMatch(/^[0-9a-f]{16}$/)
  // um caminho deste PC mudaria a impressão digital quando o GitHub gerasse o mesmo pacote
  expect(text('service.js')).not.toMatch(/Users[\\/]|node_modules/)
})

it('para atualizar, as TVs baixam as mesmas telas do pacote, com o aviso da versão', () => {
  const web = webFiles(built)
  const update = JSON.parse(String(web['update.json']))
  expect(update).toMatchObject({ version, shell: built.shell })
  for (const ext of ['js', 'css']) {
    const { name, size, sha256 } = update[ext]
    const data = Buffer.from(web[name])
    expect(data.equals(Buffer.from(files[`app.${ext}`]))).toBe(true)
    expect(data.length).toBe(size)
    expect(createHash('sha256').update(data).digest('hex')).toBe(sha256)
  }
})

it('nenhum segredo entra no pacote', () => {
  expect(text('app.js') + text('service.js')).not.toMatch(/sb_secret_\w{8}/)
})

it('o .wgt abre e devolve os mesmos arquivos', async () => {
  const at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wgt-')), 'app.wgt')
  fs.writeFileSync(at, zip(files))
  const inside = await unzipper.Open.file(at)
  expect(inside.files.map((f: { path: string }) => f.path)).toEqual(Object.keys(files))
  for (const f of inside.files) expect((await f.buffer()).equals(Buffer.from(files[f.path])), f.path).toBe(true)
})

// @vitest-environment node
// O pacote que vai para a TV: completo, em JavaScript de 2015 e com o config.xml que ela aceita.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parse } from 'acorn'
import unzipper from 'unzipper'
import { beforeAll, expect, it } from 'vitest'
import { buildTv, zip } from '../scripts/tv.mjs'

let files: Record<string, string | Uint8Array>
let version: string
const text = (name: string) => Buffer.from(files[name]).toString('utf8')

beforeAll(async () => {
  ;({ files, version } = await buildTv())
}, 120_000)

it('leva tudo o que a página e o config.xml pedem', () => {
  const asked = [
    ...[...text('index.html').matchAll(/(?:src|href)="([^"$]+)"/g)].map((m) => m[1]),
    ...[...text('config.xml').matchAll(/src="([^"]+)"/g)].map((m) => m[1]),
    ...[...text('app.css').matchAll(/url\(["']?([^"')]+)/g)].map((m) => m[1].replace('./', '')),
  ].filter((name) => !name.startsWith('data:'))
  expect(asked.length).toBeGreaterThan(6)
  for (const name of asked) expect(Object.keys(files)).toContain(name)
})

it('o JavaScript é todo de 2015: a TV de 2017 lê', () => {
  for (const name of ['app.js', 'service.js']) {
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

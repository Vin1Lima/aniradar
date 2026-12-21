// @vitest-environment node
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import type { Catalog } from './catalog.ts'
import { createAddonServer, isRemote } from './server.ts'

const servers: ReturnType<typeof createAddonServer>[] = []
afterEach(() => {
  for (const s of servers.splice(0)) s.close()
})

async function start(key?: string): Promise<string> {
  // o manifest não usa o catálogo
  const server = createAddonServer({} as Catalog, { hasSource: () => true, key })
  servers.push(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const viaTunnel = { 'cf-connecting-ip': '203.0.113.7', 'cf-ray': 'abc' }

describe('chave secreta', () => {
  it('pelo túnel só entra quem tem a chave', async () => {
    const base = await start('segredo123')
    expect((await fetch(`${base}/segredo123/manifest.json`, { headers: viaTunnel })).status).toBe(200)
    expect((await fetch(`${base}/manifest.json`, { headers: viaTunnel })).status).toBe(404)
    expect((await fetch(`${base}/outra/manifest.json`, { headers: viaTunnel })).status).toBe(404)
  })
  it('neste computador entra com ou sem a chave', async () => {
    const base = await start('segredo123')
    expect((await fetch(`${base}/manifest.json`)).status).toBe(200)
    expect((await fetch(`${base}/segredo123/manifest.json`)).status).toBe(200)
  })
  it('sem chave configurada, ninguém de fora entra', async () => {
    const base = await start()
    expect((await fetch(`${base}/manifest.json`)).status).toBe(200)
    expect((await fetch(`${base}/manifest.json`, { headers: { 'x-forwarded-for': '203.0.113.7' } })).status).toBe(404)
  })
  it('reconhece quem vem de fora', () => {
    expect(isRemote({ headers: {}, socket: { remoteAddress: '127.0.0.1' } })).toBe(false)
    expect(isRemote({ headers: {}, socket: { remoteAddress: '::ffff:127.0.0.1' } })).toBe(false)
    expect(isRemote({ headers: {}, socket: { remoteAddress: '192.168.0.20' } })).toBe(true)
    expect(isRemote({ headers: { 'cf-ray': 'x' }, socket: { remoteAddress: '127.0.0.1' } })).toBe(true)
  })
})

describe('em servidor', () => {
  it('não sobe aberto para a rede sem uma chave forte', async () => {
    const { startEraiAddon } = await import('./start.ts')
    const { tmpdir } = await import('node:os')
    const base = { cacheDir: tmpdir(), settings: { ERAI_HOST: '0.0.0.0', ERAI_PORT: '0', ERAI_CRAWL: '0' } }
    await expect(startEraiAddon(base)).rejects.toThrow(/ERAI_KEY/)
    await expect(startEraiAddon({ ...base, settings: { ...base.settings, ERAI_KEY: 'curta' } })).rejects.toThrow(/ERAI_KEY/)
  })
  it('/health responde sem chave e sem mostrar nada', async () => {
    const base = await start('segredo123')
    const res = await fetch(`${base}/health`, { headers: viaTunnel })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })
})

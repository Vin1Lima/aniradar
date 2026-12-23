// @vitest-environment node
import { createHash } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { fetchManifest, fetchStreams } from '../src/lib/addons'
import { readList } from './list.ts'
import { createMyAddon } from './server.ts'
import { readSettings } from './settings.ts'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const magnet = (hash: string, extra = '') => `magnet:?xt=urn:btih:${hash}${extra}`
const list = (torrents: unknown[], nome = 'Meu Site') => JSON.stringify({ nome, torrents })

describe('readList', () => {
  it('lê filme, episódio de série e episódio de anime', () => {
    const { name, items, problems } = readList(
      list([
        { titulo: 'Filme 1080p', imdb: 'tt0063350', link: magnet(A) },
        { titulo: 'Série T1E2', imdb: 'tt0903747', temporada: 1, episodio: 2, link: magnet(A) },
        { titulo: 'Anime 01', mal: 52991, kitsu: 46474, episodio: 1, link: magnet(B) },
        { titulo: 'Filme de anime', mal: 199, link: 'https://meusite.test/x.torrent' },
      ]),
    )
    expect(name).toBe('Meu Site')
    expect(problems).toEqual([])
    expect(items.map((i) => i.ids)).toEqual([
      ['movie/tt0063350'],
      ['series/tt0903747:1:2'],
      ['series/mal:52991:1', 'series/kitsu:46474:1'],
      ['movie/mal:199'],
    ])
  })

  it('pula o item errado, diz qual é e aproveita os outros', () => {
    const { items, problems } = readList(
      list([
        { titulo: 'Sem link', imdb: 'tt1' },
        { titulo: 'Sem número', link: magnet(A) },
        { titulo: 'Só temporada', imdb: 'tt1', temporada: 1, link: magnet(A) },
        { titulo: 'Link estranho', imdb: 'tt1', link: 'file:///C:/segredo.torrent' },
        { imdb: 'tt1', link: magnet(A) },
        { titulo: 'Bom', imdb: 'tt1', link: magnet(A) },
      ]),
    )
    expect(items.map((i) => i.title)).toEqual(['Bom'])
    expect(problems).toHaveLength(5)
    expect(problems[0]).toBe('Item 1 (Sem link): falta o "link" (magnet ou endereço http do .torrent).')
  })

  it('só dublados: vale o título ou o campo "dublado", que manda', () => {
    const t = (titulo: string, dublado?: boolean) => ({ titulo, dublado, imdb: 'tt1', link: magnet(A) })
    const { items, notDubbed, problems } = readList(
      list([
        t('A 01 Dublado 1080p'),
        t('B 01 [Dual Audio PT-BR]'),
        t('C 01 1080p', true),
        t('D 01 Legendado'),
        t('E 01 Dual Audio'),
        t('F 01 English Dub'),
        t('G 01 Dual Audio [Legenda PT-BR]'),
        t('H 01 Dublado', false),
      ]),
      { onlyDubbed: true },
    )
    // sem "dublado" no título, ele entra: é por ele que o ViStream reconhece e põe na frente
    expect(items.map((i) => i.title)).toEqual(['A 01 Dublado 1080p', 'B 01 [Dual Audio PT-BR]', 'C 01 1080p Dublado'])
    expect(notDubbed).toBe(5)
    expect(problems).toEqual([])
  })

  it('endereço que devolve uma página em vez da lista explica o que falta', () => {
    expect(() => readList('\n<!DOCTYPE html><html>')).toThrow(/página do site, não a lista/)
  })

  it('lista que não é JSON, ou sem "torrents", dá erro claro', () => {
    expect(() => readList('{oi')).toThrow(/não é um JSON válido/)
    expect(() => readList('{}')).toThrow(/"torrents"/)
  })
})

describe('readSettings', () => {
  const key = 'abcdefgh12345678'

  it('no PC vale o config.json, só para este computador', () => {
    expect(readSettings({ linkDoSite: ' https://meusite.test/ ', soDublados: true }, {})).toMatchObject({
      linkDoSite: 'https://meusite.test/',
      soDublados: true,
      host: '127.0.0.1',
      port: 7020,
      key: undefined,
    })
  })

  it('no servidor, as variáveis valem no lugar dele', () => {
    const env = { MEU_ADDON_SITE: 'https://b.test/', MEU_ADDON_HOST: '0.0.0.0', MEU_ADDON_KEY: key, MEU_ADDON_TUDO_DUBLADO: '1', PORT: '10000' }
    expect(readSettings({ linkDoSite: 'https://a.test/', tudoDublado: false }, env)).toMatchObject({
      linkDoSite: 'https://b.test/',
      tudoDublado: true,
      host: '0.0.0.0',
      port: 10000,
      key,
    })
  })

  it('não abre para fora sem uma chave boa, nem com endereço errado', () => {
    expect(() => readSettings({}, { MEU_ADDON_HOST: '0.0.0.0' })).toThrow(/MEU_ADDON_KEY/)
    expect(() => readSettings({}, { MEU_ADDON_HOST: '0.0.0.0', MEU_ADDON_KEY: 'curta' })).toThrow(/16 caracteres/)
    expect(() => readSettings({}, { MEU_ADDON_KEY: 'com/barra+e=igual' })).toThrow(/só pode ter/)
    expect(() => readSettings({}, { MEU_ADDON_SITE: 'meusite.test' })).toThrow(/MEU_ADDON_SITE/)
  })
})

describe('servidor', () => {
  const closers: (() => void)[] = []
  afterEach(() => closers.splice(0).forEach((c) => c()))

  async function start(load: () => Promise<string>, download?: (url: string) => Promise<Uint8Array>, extra = {}) {
    let now = 0
    const logs: string[] = []
    const server = createMyAddon({ load, download, log: (m) => logs.push(m), now: () => now, ...extra })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    closers.push(() => server.close())
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/manifest.json`
    return { url, logs, later: (ms: number) => (now += ms) }
  }

  it('o ViStream aceita o manifest e recebe o torrent do episódio pedido', async () => {
    const { url } = await start(async () =>
      list([
        { titulo: 'Anime 01 1080p', mal: 1, episodio: 1, tamanho: '1.4 GB', seeds: 12, arquivo: 3, link: magnet(A, '&tr=udp%3A%2F%2Ft.test%3A1') },
        { titulo: 'Anime 02 1080p', mal: 1, episodio: 2, link: magnet(B) },
      ]),
    )
    const addon = await fetchManifest(url)
    expect(addon).toMatchObject({ name: 'Meu Site', idPrefixes: ['tt', 'kitsu', 'mal'] })
    const streams = await fetchStreams(addon, 'series/mal:1:1')
    expect(streams).toHaveLength(1)
    expect(streams[0]).toMatchObject({ title: 'Anime 01 1080p', seeders: 12, fileIdx: 3 })
    expect(streams[0].magnet).toContain(A)
    expect(streams[0].magnet).toContain(encodeURIComponent('udp://t.test:1'))
    expect(await fetchStreams(addon, 'series/mal:1:9')).toEqual([])
  })

  it('de fora, só entra com a chave no endereço; /health não mostra nada', async () => {
    const key = 'abcdefgh12345678'
    const { url } = await start(async () => list([{ titulo: 'Anime 01', mal: 1, episodio: 1, link: magnet(A) }]), undefined, { key })
    const base = url.replace('/manifest.json', '')
    // o proxy da hospedagem repassa o endereço de quem pediu
    const outside = (path: string) => fetch(base + path, { headers: { 'x-forwarded-for': '203.0.113.9' } })
    expect((await outside('/manifest.json')).status).toBe(404)
    expect((await outside('/stream/series/mal:1:1.json')).status).toBe(404)
    expect((await outside('/chave-errada-1234/manifest.json')).status).toBe(404)
    expect(await (await outside('/health')).json()).toEqual({ ok: true })
    expect((await outside(`/${key}/manifest.json`)).status).toBe(200)
    const addon = await fetchManifest(`${base}/${key}/manifest.json`)
    expect(await fetchStreams(addon, 'series/mal:1:1')).toHaveLength(1)
    // neste computador, continua sem chave
    expect((await fetch(url)).status).toBe(200)
  })

  it('com nome e filtro da configuração, o app só recebe os dublados', async () => {
    const { url } = await start(
      async () =>
        list([
          { titulo: 'Anime 01 Dublado', mal: 1, episodio: 1, link: magnet(A) },
          { titulo: 'Anime 01 Legendado', mal: 1, episodio: 1, link: magnet(B) },
        ]),
      undefined,
      { name: 'Animes Dublados', onlyDubbed: true },
    )
    const addon = await fetchManifest(url)
    expect(addon.name).toBe('Animes Dublados')
    expect((await fetchStreams(addon, 'series/mal:1:1')).map((s) => s.title)).toEqual(['Anime 01 Dublado'])
  })

  it('link de .torrent vira o código do torrent; se o arquivo falhar, os outros continuam', async () => {
    const info = 'd6:lengthi5e4:name1:ae'
    const { url, logs } = await start(
      async () =>
        list([
          { titulo: 'Filme A', imdb: 'tt1', link: 'https://meusite.test/a.torrent' },
          { titulo: 'Filme B', imdb: 'tt1', link: 'https://meusite.test/fora.torrent' },
        ]),
      async (u) => {
        if (u.includes('fora')) throw new Error('erro 404')
        return Buffer.from(`d4:info${info}e`)
      },
    )
    const streams = await fetchStreams(await fetchManifest(url), 'movie/tt1')
    expect(streams.map((s) => s.title)).toEqual(['Filme A'])
    expect(streams[0].magnet).toContain(createHash('sha1').update(info).digest('hex'))
    expect(logs.join('\n')).toContain('Filme B')
  })

  it('lê a lista de novo depois de um minuto e, se ela falhar, fica com a última boa', async () => {
    let text = list([{ titulo: 'Velho', imdb: 'tt1', link: magnet(A) }])
    const { url, later } = await start(async () => {
      if (!text) throw new Error('fora do ar')
      return text
    })
    const addon = await fetchManifest(url)
    const titles = async () => (await fetchStreams(addon, 'movie/tt1')).map((s) => s.title)
    expect(await titles()).toEqual(['Velho'])
    text = list([{ titulo: 'Novo', imdb: 'tt1', link: magnet(A) }])
    expect(await titles()).toEqual(['Velho'])
    later(61_000)
    expect(await titles()).toEqual(['Novo'])
    text = ''
    later(61_000)
    expect(await titles()).toEqual(['Novo'])
  })
})

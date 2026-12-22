import { beforeEach, expect, it } from 'vitest'
import type { Addon } from '../addons'
import { ERAI_ADDON } from '../addons'
import { cleanDefaults, clearKinds, hasLocalData, kindOfKey, mergeKind, readKind, SYNC_KEYS, writeKind } from './data'
import { noteWrite, onWrite } from './writes'

const addon = (manifestUrl: string, extra: Partial<Addon> = {}): Addon => ({
  id: manifestUrl,
  name: 'A',
  manifestUrl,
  base: manifestUrl.replace(/\/manifest\.json$/, ''),
  ...extra,
})

beforeEach(() => localStorage.clear())

it('lista: cada título fica com a edição mais recente, sem perder os de um lado só', () => {
  const local = { '1': { id: 1, updatedAt: 50, status: 'watching' }, '2': { id: 2, updatedAt: 10 } }
  const account = { '1': { id: 1, updatedAt: 40, status: 'completed' }, '3': { id: 3, updatedAt: 5 } }
  expect(mergeKind('list', local, account)).toEqual({
    '1': { id: 1, updatedAt: 50, status: 'watching' },
    '2': { id: 2, updatedAt: 10 },
    '3': { id: 3, updatedAt: 5 },
  })
})

it('posições: por vídeo fica a mais recente', () => {
  const local = { a: { time: 100, duration: 1000, at: 1 }, b: { time: 5, duration: 9, at: 9 } }
  const account = { a: { time: 600, duration: 1000, at: 2 } }
  expect(mergeKind('resume', local, account)).toEqual({ a: account.a, b: local.b })
})

it('add-ons e feeds juntam sem duplicar; feed padrão fica o da conta', () => {
  const t = addon('https://torrentio.strem.fun/manifest.json')
  const b = addon('https://b.example/manifest.json')
  expect(mergeKind('addons', [t, b], [t])).toEqual([t, b])
  expect(mergeKind('feeds', [{ url: 'u1', title: '1' }], [{ url: 'u1', title: 'x' }, { url: 'u2', title: '2' }])).toEqual([
    { url: 'u1', title: 'x' },
    { url: 'u2', title: '2' },
  ])
  expect(mergeKind('feed_default', 'local', 'conta')).toBe('conta')
  expect(mergeKind('feed_default', 'local', null)).toBe('local')
})

it('padrão do dono: tira chave de serviço pago do Torrentio', () => {
  const t = addon('https://torrentio.strem.fun/providers=yts|realdebrid=ABC123|language=portuguese/manifest.json')
  const [clean] = cleanDefaults([t], [], null).addons
  expect(clean.manifestUrl).toBe('https://torrentio.strem.fun/providers=yts|language=portuguese/manifest.json')
  expect(clean.base).toBe('https://torrentio.strem.fun/providers=yts|language=portuguese')
  const only = cleanDefaults([addon('https://torrentio.strem.fun/realdebrid=XYZ/manifest.json')], [], null).addons[0]
  expect(only.manifestUrl).toBe('https://torrentio.strem.fun/manifest.json')
})

it('padrão do dono: deixa de fora add-on com chave, configuração codificada e a Erai-raws', () => {
  const keep = addon('https://94c8cb9f702d-brazuca-torrents.baby-beamup.club/manifest.json')
  const { addons } = cleanDefaults(
    [
      keep,
      addon('https://outro.example/alldebrid=K/manifest.json'),
      addon(`https://comet.example/${'eyJkZWJyaWRBcGlLZXkiOiJhYmMiLCJ4IjoxfQ'.repeat(2)}/manifest.json`),
      addon('https://x.example/manifest.json?apikey=1'),
      ERAI_ADDON,
    ],
    [],
    null,
  )
  expect(addons).toEqual([keep])
})

it('padrão do dono: feed com token fica de fora, e o feed padrão também', () => {
  const pub = { url: 'https://nyaa.si/?page=rss&q=erai', title: 'Nyaa' }
  const priv = { url: 'https://site.example/rss?token=abc', title: 'Meu' }
  expect(cleanDefaults([], [pub, priv], priv.url)).toEqual({ addons: [], feeds: [pub], feed_default: null })
  expect(cleanDefaults([], [pub], pub.url).feed_default).toBe(pub.url)
})

it('lê e grava os tipos; JSON quebrado vira undefined e não conta como dado', () => {
  expect(hasLocalData(localStorage)).toBe(false)
  localStorage.setItem(SYNC_KEYS.list, '{quebrado')
  expect(readKind(localStorage, 'list')).toBeUndefined()
  localStorage.setItem(SYNC_KEYS.addons, '[]')
  expect(hasLocalData(localStorage)).toBe(false)

  const heard: string[] = []
  const off = onWrite((k) => heard.push(k))
  writeKind(localStorage, 'feed_default', 'https://f')
  writeKind(localStorage, 'list', { '1': { id: 1 } })
  expect(heard).toEqual([]) // o que vem da conta não conta como edição local
  expect(readKind(localStorage, 'feed_default')).toBe('https://f')
  expect(hasLocalData(localStorage)).toBe(true)
  clearKinds(localStorage)
  expect(hasLocalData(localStorage)).toBe(false)
  noteWrite('x')
  off()
  noteWrite('y')
  expect(heard).toEqual(['x'])
})

it('padrão do dono: sem usuário e senha no endereço e sem repetidos', () => {
  const t = addon('https://torrentio.strem.fun/manifest.json')
  const { addons } = cleanDefaults(
    [addon('https://eu:senha@x.example/manifest.json'), t, addon('https://torrentio.strem.fun/realdebrid=K/manifest.json')],
    [],
    null,
  )
  expect(addons.map((a) => a.manifestUrl)).toEqual(['https://torrentio.strem.fun/manifest.json'])
})

it('preferências: sincronizam pela chave própria e a conta vale quando tem valor', () => {
  expect(SYNC_KEYS.prefs).toBe('aniradar:prefs:v1')
  expect(kindOfKey('aniradar:prefs:v1')).toBe('prefs')
  expect(mergeKind('prefs', { ptDub: true }, null)).toEqual({ ptDub: true })
  expect(mergeKind('prefs', { ptDub: true }, {})).toEqual({ ptDub: true })
  expect(mergeKind('prefs', { ptDub: true }, { ptDub: false })).toEqual({ ptDub: false })
  expect(mergeKind('prefs', undefined, { ptDub: true })).toEqual({ ptDub: true })
})

it('títulos assistidos: o mais novo vence, inclusive o × de outro aparelho', () => {
  expect(SYNC_KEYS.watched).toBe('aniradar:watched:v1')
  expect(kindOfKey('aniradar:watched:v1')).toBe('watched')
  const shown = { id: 1, title: 'A', cover: '', episode: '5', resumeKey: 'A — Ep 5', at: 100 }
  const hidden = { ...shown, hidden: true, at: 200 }
  expect(mergeKind('watched', { '1': hidden }, { '1': shown })).toEqual({ '1': hidden })
  expect(mergeKind('watched', { '1': shown }, { '1': hidden })).toEqual({ '1': hidden })
  const other = { ...shown, id: 2, at: 50 }
  expect(mergeKind('watched', { '2': other }, { '1': shown })).toEqual({ '1': shown, '2': other })
})

it('padrão para todos: feeds e add-ons com senha ou chave no endereço ficam de fora', () => {
  const feed = (url: string) => ({ url, title: 'x' })
  const secret = [
    'https://ana:senha@tracker.exemplo/rss',
    'https://tracker.exemplo/rss?api_key=abc',
    'https://tracker.exemplo/rss/5.0123456789abcdef0123456789abcdef',
    'https://tracker.exemplo/rss?u=9f8e7d6c5b4a39281706f5e4',
  ]
  const open = ['https://nyaa.si/?page=rss&q=one+piece+1080p&c=1_2', 'https://subsplease.org/rss/?r=1080', 'https://exemplo.com/feed/animes-da-temporada-de-outono-2026.xml']
  const d = cleanDefaults([], [...secret, ...open].map(feed), secret[0])
  expect(d.feeds.map((f) => f.url)).toEqual(open)
  expect(d.feed_default).toBeNull()

  expect(cleanDefaults([addon('https://addon.exemplo/0123456789abcdef01234567/manifest.json'), addon('https://addon.exemplo/stremio/v1/manifest.json')], [], null).addons.map((a) => a.id)).toEqual([
    'https://addon.exemplo/stremio/v1/manifest.json',
  ])
})

it('posições e assistidos juntos não passam do limite guardado', () => {
  const many = (from: number, n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`v${from + i}`, { time: 60, duration: 100, at: from + i }]))
  const merged = mergeKind('resume', many(0, 250), many(250, 250)) as object
  expect(Object.keys(merged)).toHaveLength(300)
  expect(merged).toHaveProperty('v499')
  expect(merged).not.toHaveProperty('v199')
  expect(Object.keys(mergeKind('watched', many(0, 150), many(150, 150)) as object)).toHaveLength(200)
})

it('só com marcas de itens tirados não há dados para levar para a conta', () => {
  localStorage.setItem(SYNC_KEYS.list, JSON.stringify({ '1': { id: 1, deleted: true, updatedAt: 1 } }))
  localStorage.setItem(SYNC_KEYS.resume, JSON.stringify({ a: { time: 0, duration: null, at: 1 } }))
  expect(hasLocalData(localStorage)).toBe(false)
})

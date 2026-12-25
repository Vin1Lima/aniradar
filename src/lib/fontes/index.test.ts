import { afterEach, expect, it, vi } from 'vitest'
import { clearSourcesCache, gatherVersions } from '../sources'
import { FONTES, fonteOf, fontesHere } from './index'

afterEach(() => {
  delete window.aniradar
  vi.unstubAllGlobals()
  clearSourcesCache()
})

it('cada fonte tem nome, endereço próprio e uma linha de apresentação', () => {
  expect(FONTES.map((f) => f.addon.name)).toEqual([
    'Anime Fire',
    'DattebayoBR',
    'AnimesFHD',
    'Animes Online CC',
    'BetterAnime',
    'AnimeQ',
    'Meus Animes',
    'Donghua no Sekai',
  ])
  expect(new Set(FONTES.map((f) => f.addon.base)).size).toBe(FONTES.length)
  for (const f of FONTES) {
    expect(f.addon.base).toMatch(/^vistream:\/\/[a-z]+$/)
    expect(f.about.length).toBeGreaterThan(10)
    expect(fonteOf(f.addon)).toBe(f)
  }
})

it('na TV ficam de fora as que precisam dizer de que página o pedido veio', () => {
  const tv = fontesHere(true).map((f) => f.addon.name)
  expect(tv).not.toContain('DattebayoBR')
  expect(tv).not.toContain('Donghua no Sekai')
  expect(tv).toContain('Anime Fire')
  expect(fontesHere(false)).toHaveLength(FONTES.length)
})

it('fonte que não vale na TV, vinda com a conta, fica quieta lá: nem pergunta ao site nem aparece como falha', async () => {
  window.aniradar = { desktop: true, platform: 'tv', helperUrl: 'http://127.0.0.1:8787' } as typeof window.aniradar
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(decodeURIComponent(String(url)))
      const body = { data: [{ relationships: { item: { data: { type: 'anime', id: '46474' } } } }] }
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }
    }),
  )
  const dattebayo = FONTES.find((f) => f.addon.name === 'DattebayoBR')!
  const found = await gatherVersions({ episode: 1, idMal: 52991, movie: false, addons: [dattebayo.addon], feedVersions: [] })
  expect(found).toMatchObject({ versions: [], failed: [] })
  expect(asked.some((u) => u.includes('dattebayo'))).toBe(false)
})

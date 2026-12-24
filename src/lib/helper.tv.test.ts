// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DesktopBridge } from './desktop'

const answer = (body: BodyInit | null, status = 200) => new Response(body, { status })
const wake = vi.fn<() => Promise<boolean>>()

beforeEach(() => {
  vi.resetModules()
  wake.mockReset().mockResolvedValue(true)
  window.aniradar = { desktop: true, platform: 'tv', helperUrl: 'http://127.0.0.1:8787', wake } as unknown as DesktopBridge
})
afterEach(() => {
  delete window.aniradar
  vi.unstubAllGlobals()
})

it('perguntar se o serviço está ligado acorda o serviço da TV', async () => {
  const { helperOnline } = await import('./helper')
  expect(await helperOnline()).toBe(true)
  wake.mockResolvedValue(false)
  expect(await helperOnline()).toBe(false)
})

it('o .torrent é baixado pela TV, que aceita os certificados novos, e entregue pronto ao serviço', async () => {
  const calls: [string, RequestInit | undefined][] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push([url, init])
    return url.startsWith('https://') ? answer(new Uint8Array([100, 101])) : answer('{"infoHash":"abc"}')
  })
  const { addTorrent } = await import('./helper')
  expect(await addTorrent({ url: 'https://site.com/a.torrent' })).toBe('abc')
  expect(calls[1][0]).toBe('http://127.0.0.1:8787/torrents')
  expect((calls[1][1]!.headers as Record<string, string>)['Content-Type']).toBe('application/x-bittorrent')
})

it('se a TV não consegue baixar o .torrent, o serviço tenta', async () => {
  const bodies: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://')) throw new TypeError('rede')
    bodies.push(init!.body)
    return answer('{"infoHash":"abc"}')
  })
  const { addTorrent } = await import('./helper')
  expect(await addTorrent({ url: 'https://site.com/a.torrent' })).toBe('abc')
  expect(bodies).toEqual(['{"url":"https://site.com/a.torrent"}'])
})

it('o feed é lido direto pela TV; sem resposta, pelo serviço', async () => {
  let direct = true
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.startsWith('http://127.0.0.1')) return answer('<rss>serviço</rss>')
    if (!direct) throw new TypeError('rede')
    return answer('<rss>direto</rss>')
  })
  const { loadFeedXml } = await import('./helper')
  expect(await loadFeedXml('https://site.com/rss')).toContain('direto')
  direct = false
  expect(await loadFeedXml('https://site.com/rss')).toContain('serviço')
})

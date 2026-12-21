import { afterEach, describe, expect, it, vi } from 'vitest'
import { addTorrent, fetchFeedText, helperOnline, HELPER_URL, removeTorrent, streamUrl, torrentInfo } from './helper'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function stubFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const mock = vi.fn(impl)
  vi.stubGlobal('fetch', mock)
  return mock
}

afterEach(() => vi.unstubAllGlobals())

describe('cliente do ajudante', () => {
  it('helperOnline não rejeita quando o ajudante está desligado', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(helperOnline()).resolves.toBe(false)
    stubFetch(async () => json({ ok: true }))
    await expect(helperOnline()).resolves.toBe(true)
  })

  it('addTorrent manda o magnet em JSON e devolve o hash', async () => {
    const mock = stubFetch(async () => json({ infoHash: 'abc' }))
    await expect(addTorrent({ magnet: 'magnet:?xt=urn:btih:abc' })).resolves.toBe('abc')
    const [url, init] = mock.mock.calls[0]
    expect(url).toBe(`${HELPER_URL}/torrents`)
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(init?.body).toBe('{"magnet":"magnet:?xt=urn:btih:abc"}')
  })

  it('addTorrent manda o arquivo .torrent como bytes', async () => {
    const mock = stubFetch(async () => json({ infoHash: 'abc' }))
    const file = new File([new Uint8Array([1, 2])], 'a.torrent')
    await addTorrent(file)
    const init = mock.mock.calls[0][1]
    expect(init?.headers).toEqual({ 'Content-Type': 'application/x-bittorrent' })
    expect(init?.body).toBe(file)
  })

  it('erro do ajudante vira Error com a mensagem dele', async () => {
    stubFetch(async () => json({ error: 'Link magnet inválido.' }, 400))
    await expect(addTorrent({ magnet: 'x' })).rejects.toThrow('Link magnet inválido.')
    stubFetch(async () => new Response('oops', { status: 500 }))
    await expect(torrentInfo('abc')).rejects.toThrow('O ajudante respondeu com erro 500.')
  })

  it('fetchFeedText codifica o endereço', async () => {
    const mock = stubFetch(async () => new Response('<rss/>'))
    await expect(fetchFeedText('https://example.com/rss?a=1&b=2')).resolves.toBe('<rss/>')
    expect(mock.mock.calls[0][0]).toBe(`${HELPER_URL}/feed?url=https%3A%2F%2Fexample.com%2Frss%3Fa%3D1%26b%3D2`)
  })

  it('removeTorrent nunca rejeita', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(removeTorrent('abc')).resolves.toBeUndefined()
  })

  it('streamUrl aponta para o arquivo', () => {
    expect(streamUrl('abc', 5)).toBe(`${HELPER_URL}/stream/abc/5`)
  })
})

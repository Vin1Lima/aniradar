// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { DesktopBridge } from './desktop'

afterEach(() => {
  delete window.aniradar
  vi.unstubAllGlobals()
})

it('na TV, um .torrent que demorou a baixar não derruba o vídeo aberto depois', async () => {
  window.aniradar = { desktop: true, platform: 'tv', helperUrl: 'http://127.0.0.1:8787', wake: async () => true } as unknown as DesktopBridge
  let arrive: (r: Response) => void = () => {}
  const sent: string[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.startsWith('https://')) return new Promise<Response>((r) => (arrive = r))
    sent.push(`${init?.method} ${typeof init?.body === 'string' ? init.body : 'arquivo'}`)
    return Promise.resolve(new Response('{"infoHash":"bbb"}'))
  })
  const { useTorrent } = await import('./useTorrent')
  const { result, unmount } = renderHook(() => useTorrent())
  let first: Promise<boolean> | undefined
  await act(async () => {
    first = result.current.watch({ url: 'https://site.com/a.torrent' }, { title: 'A' })
    await new Promise((r) => setTimeout(r, 0))
    await result.current.watch({ magnet: 'magnet:?xt=b' }, { title: 'B' })
    arrive(new Response(new Uint8Array([100, 101])))
    expect(await first).toBe(false)
  })
  expect(sent).toEqual(['POST {"magnet":"magnet:?xt=b"}'])
  expect(result.current.active?.title).toBe('B')
  unmount()
})

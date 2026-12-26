import { expect, it } from 'vitest'
import { covers, parsePlaylist, segmentsAround } from './playlist'

const TEXT = `#EXTM3U
#EXT-X-VERSION:7
#EXT-X-MAP:URI="init.mp4"
#EXTINF:2.000000,
lista0.m4s
#EXTINF:2.500000,
lista1.m4s
`

it('lê os pedaços prontos, no tempo do filme', () => {
  expect(parsePlaylist(TEXT, 100)).toEqual({
    segments: [
      { n: 0, from: 100, to: 102 },
      { n: 1, from: 102, to: 104.5 },
    ],
    done: false,
  })
  expect(parsePlaylist(`${TEXT}#EXT-X-ENDLIST\n`, 0).done).toBe(true)
})

it('arquivo pela metade ou vazio não inventa pedaço', () => {
  expect(parsePlaylist('', 0)).toEqual({ segments: [], done: false })
  expect(parsePlaylist('#EXTINF:2.0,\nlis', 0).segments).toEqual([])
})

it('manda só os pedaços perto do ponto da sala', () => {
  const segments = Array.from({ length: 100 }, (_, n) => ({ n, from: n * 2, to: n * 2 + 2 }))
  const near = segmentsAround(segments, 100)
  expect(near[0].to).toBeGreaterThan(90)
  expect(near[0].from).toBeLessThanOrEqual(90)
  expect(near.at(-1)!.from).toBeLessThan(140)
  expect(near.length).toBeLessThan(30)
})

it('um pulo cabe no trecho se já está pronto ou quase', () => {
  const run = { start: 100, segments: [{ n: 5, from: 110, to: 112 }, { n: 6, from: 112, to: 114 }], done: false }
  expect(covers(run, 113)).toBe(true)
  expect(covers(run, 120)).toBe(true)
  expect(covers(run, 105)).toBe(false) // já apagado
  expect(covers(run, 300)).toBe(false)
  expect(covers({ ...run, done: true }, 114.2)).toBe(true)
  expect(covers({ start: 100, segments: [], done: false }, 103)).toBe(true)
  expect(covers({ start: 100, segments: [], done: false }, 50)).toBe(false)
})

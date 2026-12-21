import { describe, expect, it } from 'vitest'
import { buildMagnet, parseMagnet } from './magnet'

const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10'

describe('parseMagnet', () => {
  it('lê hash hex e deixa em minúsculas', () => {
    expect(parseMagnet(`magnet:?xt=urn:btih:${HASH.toUpperCase()}`)?.infoHash).toBe(HASH)
  })

  it('converte hash base32 para hex', () => {
    const m = parseMagnet('magnet:?xt=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
    expect(m?.infoHash).toBe('0'.repeat(40))
  })

  it('lê nome e trackers', () => {
    const m = parseMagnet(
      `magnet:?xt=urn:btih:${HASH}&dn=Sintel+1080p&tr=udp%3A%2F%2Fa.example%3A80&tr=wss%3A%2F%2Fb.example`,
    )
    expect(m).toEqual({
      infoHash: HASH,
      name: 'Sintel 1080p',
      trackers: ['udp://a.example:80', 'wss://b.example'],
    })
  })

  it('recusa o que não é magnet btih', () => {
    expect(parseMagnet('magnet:?xt=urn:sha1:abc')).toBeNull()
    expect(parseMagnet('https://example.com/a.torrent')).toBeNull()
    expect(parseMagnet(`magnet:?xt=urn:btih:${HASH.slice(0, 20)}`)).toBeNull()
    expect(parseMagnet('')).toBeNull()
  })
})

describe('buildMagnet', () => {
  it('monta um magnet que volta ao mesmo hash', () => {
    const text = buildMagnet(HASH.toUpperCase(), 'A B')
    expect(text).toContain('dn=A%20B')
    expect(parseMagnet(text)).toEqual({ infoHash: HASH, name: 'A B', trackers: [] })
  })

  it('funciona sem nome', () => {
    expect(buildMagnet(HASH)).toBe(`magnet:?xt=urn:btih:${HASH}`)
  })
})

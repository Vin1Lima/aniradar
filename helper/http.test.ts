// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { contentType, isAllowed, isVideoFile, parseRange } from './http.ts'

describe('parseRange', () => {
  it('sem cabeçalho devolve null', () => {
    expect(parseRange(undefined, 100)).toBeNull()
  })
  it('entende os formatos de Range', () => {
    expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 })
    expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 })
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 })
  })
  it('recusa o que não dá para atender', () => {
    for (const h of ['bytes=200-', 'abc', 'bytes=-', 'bytes=20-10', 'bytes=0-1,5-6', 'bytes=-0']) {
      expect(parseRange(h, 100)).toBe('invalid')
    }
  })
})

describe('isAllowed', () => {
  const cfg = { port: 8787, origins: ['http://localhost:5173'] }
  it('sem Origin só aceita /stream e /status', () => {
    expect(isAllowed({ method: 'GET', path: '/status', host: '127.0.0.1:8787' }, cfg)).toBe(true)
    expect(isAllowed({ method: 'GET', path: '/stream/abc/0', host: 'localhost:8787' }, cfg)).toBe(true)
    expect(isAllowed({ method: 'GET', path: '/feed', host: '127.0.0.1:8787' }, cfg)).toBe(false)
    expect(isAllowed({ method: 'GET', path: '/torrents/abc', host: '127.0.0.1:8787' }, cfg)).toBe(false)
    expect(isAllowed({ method: 'GET', path: '/feed', host: '127.0.0.1:8787', origin: 'http://localhost:5173' }, cfg)).toBe(true)
  })
  it('recusa Host de fora (DNS rebinding)', () => {
    expect(isAllowed({ method: 'GET', path: '/status', host: 'evil.com' }, cfg)).toBe(false)
    expect(isAllowed({ method: 'GET', path: '/status', host: '127.0.0.1:9999' }, cfg)).toBe(false)
    expect(isAllowed({ method: 'GET', path: '/status' }, cfg)).toBe(false)
  })
  it('recusa Origin fora da lista', () => {
    expect(isAllowed({ method: 'GET', path: '/status', host: '127.0.0.1:8787', origin: 'https://evil.com' }, cfg)).toBe(false)
  })
  it('exige Origin permitida para mudar estado', () => {
    expect(isAllowed({ method: 'POST', path: '/torrents', host: '127.0.0.1:8787' }, cfg)).toBe(false)
    expect(isAllowed({ method: 'DELETE', path: '/torrents/abc', host: '127.0.0.1:8787' }, cfg)).toBe(false)
    expect(isAllowed({ method: 'POST', path: '/torrents', host: '127.0.0.1:8787', origin: 'http://localhost:5173' }, cfg)).toBe(true)
  })
})

describe('arquivos', () => {
  it('reconhece vídeo pela extensão', () => {
    expect(isVideoFile('Ep 01.MKV')).toBe(true)
    expect(isVideoFile('capa.jpg')).toBe(false)
    expect(isVideoFile('semextensao')).toBe(false)
  })
  it('escolhe o content-type', () => {
    expect(contentType('a.mp4')).toBe('video/mp4')
    expect(contentType('a.mkv')).toBe('video/x-matroska')
    expect(contentType('a.txt')).toBe('application/octet-stream')
  })
})

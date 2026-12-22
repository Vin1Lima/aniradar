import { describe, expect, it } from 'vitest'
import { allowPermission, isAppUrl, playableUrl } from './guard.ts'

describe('playableUrl', () => {
  it('só http e https vão para o mpv', () => {
    expect(playableUrl('http://127.0.0.1:5000/stream/abc/0')).toBe('http://127.0.0.1:5000/stream/abc/0')
    expect(playableUrl('https://exemplo.com/video.mkv?t=1')).toBe('https://exemplo.com/video.mkv?t=1')
  })
  it('recusa arquivo do computador, pasta de rede, protocolos do mpv e o que não é endereço', () => {
    const bad = [
      'file:///C:/Users/ana/segredo.txt',
      'C:\\Users\\ana\\video.mkv',
      '\\\\servidor\\pasta\\video.mkv',
      'edl://video.mkv,0,5',
      'ytdl://abc',
      'memory://#EXTM3U',
      '--script=mal.lua',
      '',
      undefined,
      { url: 'https://exemplo.com' },
    ]
    for (const v of bad) expect(playableUrl(v)).toBeNull()
  })
})

describe('isAppUrl', () => {
  it('reconhece as páginas do app', () => {
    expect(isAppUrl('app://aniradar/index.html#/player')).toBe(true)
    expect(isAppUrl('http://localhost:5173/#/', 'http://localhost:5173')).toBe(true)
  })
  it('recusa outros sites, até os de nome parecido', () => {
    expect(isAppUrl('https://www.youtube-nocookie.com/embed/x')).toBe(false)
    expect(isAppUrl('app://outro/index.html')).toBe(false)
    expect(isAppUrl('http://localhost:5173/')).toBe(false)
    expect(isAppUrl('http://localhost:51730/', 'http://localhost:5173')).toBe(false)
    expect(isAppUrl('http://localhost:5173.mal.com/', 'http://localhost:5173')).toBe(false)
    expect(isAppUrl(undefined)).toBe(false)
  })
})

it('allowPermission: só tela cheia e copiar texto', () => {
  expect(allowPermission('fullscreen')).toBe(true)
  expect(allowPermission('clipboard-sanitized-write')).toBe(true)
  for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'hid', 'usb']) expect(allowPermission(p)).toBe(false)
})

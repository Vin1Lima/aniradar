import { describe, expect, it, vi } from 'vitest'
import { allowPermission, cleanParts, dropDefaultMenu, isAppUrl, playableUrl } from './guard.ts'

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

describe('cleanParts', () => {
  const ok = { kind: 'intro', start: 10, end: 100, length: 1400 }
  it('trecho inválido não passa', () => {
    expect(cleanParts([ok, { kind: 'credits', start: 1300, end: null, extra: 'x' }])).toEqual([ok, { kind: 'credits', start: 1300, end: null }])
    expect(cleanParts([{ ...ok, kind: 'x' }, { ...ok, start: -1 }, { ...ok, end: Infinity }, { ...ok, start: '1' }, { ...ok, end: 90000 }, null, 3])).toEqual([])
    expect(cleanParts([{ ...ok, length: 'x' }])).toEqual([{ kind: 'intro', start: 10, end: 100 }])
    expect(cleanParts([{ ...ok, scene: true }, { ...ok, scene: 'x' }])).toEqual([{ ...ok, scene: true }, ok])
    expect(cleanParts('x')).toEqual([])
    expect(cleanParts(Array(50).fill(ok))).toHaveLength(20)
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

describe('dropDefaultMenu', () => {
  it('no app instalado (e no "npm run app") tira o menu padrão do Electron, com os atalhos dele', () => {
    const menu = { setApplicationMenu: vi.fn() }
    dropDefaultMenu(menu)
    expect(menu.setApplicationMenu).toHaveBeenCalledWith(null)
  })
  it('rodando do código com o "npm run dev", o menu fica: recarregar e as ferramentas ajudam', () => {
    const menu = { setApplicationMenu: vi.fn() }
    dropDefaultMenu(menu, 'http://localhost:5173')
    expect(menu.setApplicationMenu).not.toHaveBeenCalled()
  })
})

describe('headerText', () => {
  it('aceita texto comum e recusa quebra de linha, acento e o que não é texto', async () => {
    const { headerText } = await import('./guard.ts')
    expect(headerText('ViStream')).toBe('ViStream')
    expect(headerText('a\r\nX-Outro: 1')).toBeUndefined()
    expect(headerText('ação')).toBeUndefined()
    expect(headerText('')).toBeUndefined()
    expect(headerText(42)).toBeUndefined()
    expect(headerText('x'.repeat(201))).toBeUndefined()
  })
})

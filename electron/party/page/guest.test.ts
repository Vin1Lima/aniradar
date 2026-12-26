// @vitest-environment jsdom
// O convidado abre o link no navegador: a página vem do PC de quem começou, sem Discord.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('./config.js', () => ({ rooms: null }))

const KEY = 'chave-da-sala-0123456789'
const asked: string[] = []
let full: Element | null
const enter = vi.fn(async () => {
  full = document.documentElement
  document.dispatchEvent(new Event('fullscreenchange'))
})
const leave = vi.fn(async () => {
  full = null
  document.dispatchEvent(new Event('fullscreenchange'))
})
const $ = (id: string) => document.getElementById(id)!

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.clearAllMocks()
  asked.length = 0
  full = null
  document.body.innerHTML = readFileSync(path.join(import.meta.dirname, 'index.html'), 'utf8').replace(/[\s\S]*<body[^>]*>|<\/body>[\s\S]*/g, '')
  history.replaceState(null, '', `/#${KEY}`)
  vi.stubGlobal('MediaSource', class extends EventTarget { static isTypeSupported = () => true })
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => full })
  document.documentElement.requestFullscreen = enter
  document.exitFullscreen = leave
  HTMLMediaElement.prototype.load = () => {}
  HTMLMediaElement.prototype.play = async () => {}
  HTMLMediaElement.prototype.pause = () => {}
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    if (url.endsWith('/hora')) return new Response(JSON.stringify({ now: Date.now() }))
    await new Promise((ok) => setTimeout(ok, 1000))
    return new Response(JSON.stringify({ v: '1', title: 'Filme', duration: 600, pos: 0, at: Date.now(), paused: false, speed: 1, run: null }))
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('usa a chave do link para entrar', async () => {
  await import('./app.js' as string)
  await vi.advanceTimersByTimeAsync(2000)
  const state = asked.find((u) => u.startsWith('/estado'))!
  expect(new URL(state, 'http://x').searchParams.get('g')).toBe(KEY)
  expect($('entrar').hidden).toBe(false)
  expect($('nome').textContent).toBe('Filme')
})

it('tela cheia pelo botão, por dois cliques no vídeo e pela tecla F', async () => {
  await import('./app.js' as string)
  await vi.advanceTimersByTimeAsync(2000)
  $('entrar').click()
  expect($('tela').hidden).toBe(false)
  expect($('tela').getAttribute('aria-label')).toBe('Tela cheia')
  $('tela').click()
  expect(enter).toHaveBeenCalledTimes(1)
  expect($('tela').getAttribute('aria-label')).toBe('Sair da tela cheia')
  $('video').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  expect(leave).toHaveBeenCalledTimes(1)
  expect($('tela').getAttribute('aria-label')).toBe('Tela cheia')
  dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }))
  expect(enter).toHaveBeenCalledTimes(2)
  // Ctrl+F é a busca do navegador
  dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }))
  expect(leave).toHaveBeenCalledTimes(1)
})

it('onde não dá para ter tela cheia, o botão não aparece', async () => {
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
  await import('./app.js' as string)
  await vi.advanceTimersByTimeAsync(2000)
  expect($('tela').hidden).toBe(true)
})

it('aparelho que não toca o vídeo: avisa logo, sem oferecer entrar', async () => {
  vi.stubGlobal('MediaSource', class { static isTypeSupported = () => false })
  await import('./app.js' as string)
  await vi.advanceTimersByTimeAsync(2000)
  expect($('pedido').hidden).toBe(false)
  expect($('pedido').textContent).toMatch(/não toca este vídeo.*computador/)
  expect($('entrar').hidden).toBe(true)
})

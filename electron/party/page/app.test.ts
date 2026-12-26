// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('./config.js', () => ({ rooms: { find: '/achar', key: 'k', path: '/sala/' } }))

class FakeBuffer extends EventTarget {
  timestampOffset = 0
  appendBuffer() {
    setTimeout(() => this.dispatchEvent(new Event('updateend')), 100)
  }
}
class FakeSource extends EventTarget {
  static isTypeSupported = () => true
  duration = 0
  constructor() {
    super()
    setTimeout(() => this.dispatchEvent(new Event('sourceopen')))
  }
  addSourceBuffer = () => new FakeBuffer()
}

/** a sala aberta agora; null: nenhuma */
let open: string | null
/** o que a porta responde; null: pode entrar */
let door: object | null
const asked: string[] = []
const state = (run: number) => ({
  v: String(run),
  title: 'Filme',
  duration: 600,
  pos: 0,
  at: Date.now(),
  paused: false,
  speed: 1,
  // muitos pedaços: o carregador sempre tem o que buscar
  run: { id: run, start: 0, segments: Array.from({ length: 100 }, (_, n) => ({ n, from: n * 2, to: n * 2 + 2 })) },
})

beforeEach(() => {
  vi.useFakeTimers()
  asked.length = 0
  open = 'primeira'
  door = null
  document.body.innerHTML = readFileSync(path.join(import.meta.dirname, 'index.html'), 'utf8').replace(/[\s\S]*<body[^>]*>|<\/body>[\s\S]*/g, '')
  vi.stubGlobal('MediaSource', FakeSource)
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  HTMLMediaElement.prototype.load = () => {}
  HTMLMediaElement.prototype.play = async () => {}
  HTMLMediaElement.prototype.pause = () => {}
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    if (url.startsWith('/achar')) return new Response(JSON.stringify(open))
    if (!open || !url.startsWith(`/sala/${open}/`)) throw new Error('sem resposta')
    if (url.endsWith('/hora')) return new Response(JSON.stringify({ now: Date.now() }))
    if (url.includes('/estado')) {
      if (door) return new Response(JSON.stringify(door))
      const run = open === 'primeira' ? 1 : 2
      await new Promise((ok) => setTimeout(ok, 1000))
      return new Response(JSON.stringify(state(run)))
    }
    return new Response(new Uint8Array(8))
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('espera ser aceita; a sala fecha: para de buscar o vídeo dela; abre outra: busca o da nova', async () => {
  door = { wait: 4827 }
  await import('./app.js' as string)
  await vi.advanceTimersByTimeAsync(5000)
  const $ = (id: string) => document.getElementById(id)!
  expect($('pedido').textContent).toContain('4827')
  expect($('entrar').hidden).toBe(true)
  expect(asked.some((u) => u.includes('/v/'))).toBe(false)
  door = { refused: true }
  await vi.advanceTimersByTimeAsync(5000)
  expect($('pedido').textContent).toMatch(/não deixou/)

  door = null
  await vi.advanceTimersByTimeAsync(8000)
  expect($('pedido').hidden).toBe(true)
  expect($('entrar').hidden).toBe(false)
  // a página se identifica nos pedidos, e sempre do mesmo jeito
  const groups = asked.filter((u) => /\/(estado|v)\b/.test(u)).map((u) => new URL(u, 'http://x').searchParams.get('g'))
  expect(new Set(groups).size).toBe(1)
  expect(groups[0]).toMatch(/^[\w-]{6,}$/)
  expect(asked.some((u) => u.startsWith('/sala/primeira/v/1/lista'))).toBe(true)

  open = null
  asked.length = 0
  await vi.advanceTimersByTimeAsync(20_000)
  document.getElementById('entrar')!.click()
  expect(document.getElementById('aviso')!.textContent).toMatch(/Nenhuma sala aberta/)
  expect(asked.filter((u) => u.startsWith('null'))).toEqual([])
  asked.length = 0
  await vi.advanceTimersByTimeAsync(70_000)
  expect(asked.filter((u) => !u.startsWith('/achar'))).toEqual([])

  open = 'segunda'
  await vi.advanceTimersByTimeAsync(10_000)
  expect(asked.some((u) => u.startsWith('/sala/segunda/v/2/lista'))).toBe(true)
  expect(asked.filter((u) => u.includes('primeira'))).toEqual([])
})

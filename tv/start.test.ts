// @vitest-environment jsdom
// @vitest-environment-options {"runScripts":"dangerously"}
// O que abre primeiro na TV: a versão baixada, ou a do pacote quando algo dá errado.
import fs from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeIdb } from '../src/tv/fakeIdb'

const KEY = 'vistream:tv-update'
const START = fs.readFileSync('tv/start.js', 'utf8').replace('__VERSION__', '0.8.3').replace('__SHELL__', 'casca')
const GOOD = 'document.getElementById("root").appendChild(document.createElement("i")); window.opened = "nova"'
const v = (version: string, tries = 0, shell = 'casca') => ({ version, shell, tries })

let idb: ReturnType<typeof fakeIdb>
const reload = vi.fn()
/** a janela onde os scripts da página rodam (a do vitest é uma cópia) */
const w = (globalThis as unknown as { jsdom: { window: unknown } }).jsdom.window as Window & { opened?: string }
const save = (s: object) => localStorage.setItem(KEY, JSON.stringify(s))
const saved = () => JSON.parse(localStorage.getItem(KEY)!)
/** abre o app; true se foram as telas do pacote */
async function boot(change: (code: string) => string = (c) => c) {
  document.head.innerHTML = ''
  document.body.innerHTML = '<div id="root"></div>'
  delete w.opened
  new Function('location', 'window', change(START))({ reload }, w)
  await vi.advanceTimersByTimeAsync(10)
  return !!document.querySelector('script[src="app.js"]') && !!document.querySelector('link[href="app.css"]')
}

beforeEach(() => {
  vi.useFakeTimers()
  reload.mockReset()
  localStorage.clear()
  idb = fakeIdb()
  vi.stubGlobal('indexedDB', idb.indexedDB)
  idb.data.set('0.8.4', { js: GOOD, css: 'b{}' }).set('0.8.5', { js: GOOD, css: 'b{}' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('sem nada baixado, abre as telas do pacote', async () => {
  expect(await boot()).toBe(true)
  expect(w.vistreamTv).toMatchObject({ version: '0.8.3', shell: 'casca', blocked: false })
})

it('abre a versão baixada, com o visual dela, e quando ela avisa que abriu fica valendo', async () => {
  save({ now: v('0.8.4') })
  expect(await boot()).toBe(false)
  expect(w.opened).toBe('nova')
  expect(w.vistreamTv!.version).toBe('0.8.4')
  expect(document.querySelector('style')!.textContent).toBe('b{}')
  expect(saved().now.tries).toBe(1)
  w.vistreamTv!.ok()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(saved()).toEqual({ now: v('0.8.4') })
  expect(reload).not.toHaveBeenCalled()
  expect(document.querySelector('script[src="app.js"]')).toBeNull()
})

it('a nova não abriu: volta para a anterior, e se nem essa abrir, para a do pacote', async () => {
  idb.data.set('0.8.5', { js: 'isto não é código', css: '' }).set('0.8.4', { js: 'window.opened = "nada"', css: '' })
  save({ now: v('0.8.5'), before: v('0.8.4') })
  await boot()
  await vi.advanceTimersByTimeAsync(31_000)
  expect(reload).toHaveBeenCalledTimes(1)
  expect(saved()).toEqual({ bad: '0.8.5', now: v('0.8.4') })
  await boot()
  await vi.advanceTimersByTimeAsync(31_000)
  expect(reload).toHaveBeenCalledTimes(2)
  expect(await boot()).toBe(true)
  expect(saved().now).toBeUndefined()
})

it('três aberturas sem terminar também contam como defeito', async () => {
  save({ now: v('0.8.4', 3) })
  expect(await boot()).toBe(true)
  expect(saved()).toEqual({ bad: '0.8.4' })
})

it('instalou pelo PC um pacote mais novo, ou com outro serviço: vale o pacote', async () => {
  save({ now: v('0.8.3') })
  expect(await boot()).toBe(true)
  save({ now: v('0.8.4', 0, 'outra') })
  expect(await boot()).toBe(true)
  expect(saved()).toEqual({})
})

it('o que foi baixado sumiu ou não responde: abre a do pacote', async () => {
  idb.data.clear()
  save({ now: v('0.8.4') })
  expect(await boot()).toBe(true)
  vi.stubGlobal('indexedDB', { open: () => ({}) })
  expect(await boot()).toBe(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(document.querySelectorAll('script[src="app.js"]')).toHaveLength(1)
})

it('TV que não deixa rodar o que foi baixado: abre a do pacote na hora e o app fica sabendo', async () => {
  save({ now: v('0.8.4') })
  expect(await boot((c) => c.replace('el.text = code', 'el.type = "barrado"; el.text = code'))).toBe(true)
  expect(w.vistreamTv).toMatchObject({ version: '0.8.3', blocked: true })
  expect(saved()).toEqual({ blocked: true })
})

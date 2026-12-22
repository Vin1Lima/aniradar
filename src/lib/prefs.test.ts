import { afterEach, expect, it, vi } from 'vitest'
import { onWrite } from './account/writes'
import { PREFS_KEY, readPrefs, savePrefs } from './prefs'

afterEach(() => localStorage.clear())

it('sem nada guardado, nenhuma preferência ligada', () => {
  expect(PREFS_KEY).toBe('aniradar:prefs:v1')
  expect(readPrefs(localStorage)).toEqual({})
})

it('JSON quebrado vale como nada guardado', () => {
  localStorage.setItem(PREFS_KEY, '{quebrado')
  expect(readPrefs(localStorage)).toEqual({})
  localStorage.setItem(PREFS_KEY, '[1]')
  expect(readPrefs(localStorage)).toEqual({})
})

it('guarda e lê a preferência de dublado', () => {
  savePrefs(localStorage, { ptDub: true })
  expect(readPrefs(localStorage)).toEqual({ ptDub: true })
})

it('guarda a aparência da legenda; valor estranho vindo da conta vira o padrão', () => {
  savePrefs(localStorage, { ptDub: true, sub: { size: 'large' } })
  expect(readPrefs(localStorage)).toEqual({ ptDub: true, sub: { size: 'large' } })
  localStorage.setItem(PREFS_KEY, JSON.stringify({ sub: { size: 'x' }, ptDub: 'sim' }))
  expect(readPrefs(localStorage)).toEqual({})
})

it('pular sozinho: só vale ligado ou desligado', () => {
  savePrefs(localStorage, { skipAuto: true })
  expect(readPrefs(localStorage)).toEqual({ skipAuto: true })
  localStorage.setItem(PREFS_KEY, JSON.stringify({ skipAuto: 'sim' }))
  expect(readPrefs(localStorage)).toEqual({})
})

it('opção que esta versão não conhece sobrevive a ler e gravar', () => {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ novidade: 7 }))
  savePrefs(localStorage, { ...readPrefs(localStorage), ptDub: true })
  expect(JSON.parse(localStorage.getItem(PREFS_KEY)!)).toEqual({ novidade: 7, ptDub: true })
})

it('ao guardar, avisa as telas abertas e a sincronização da conta', () => {
  const seen = vi.fn()
  const onStorage = (e: StorageEvent) => seen(e.key)
  window.addEventListener('storage', onStorage)
  const writes: string[] = []
  const stop = onWrite((key) => writes.push(key))
  savePrefs(localStorage, { ptDub: true })
  stop()
  window.removeEventListener('storage', onStorage)
  expect(seen).toHaveBeenCalledWith(PREFS_KEY)
  expect(writes).toEqual([PREFS_KEY])
})

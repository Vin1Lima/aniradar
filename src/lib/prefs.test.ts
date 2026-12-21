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

import { beforeEach, expect, it } from 'vitest'
import { authStorage, remembers, setRemember } from './remember'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

it('por padrão mantém conectado: a sessão fica no localStorage', () => {
  expect(remembers()).toBe(true)
  authStorage().setItem('sb', 'sessao')
  expect(localStorage.getItem('sb')).toBe('sessao')
  expect(sessionStorage.getItem('sb')).toBeNull()
})

it('sem manter conectado, a sessão fica só no sessionStorage e sai do localStorage', () => {
  localStorage.setItem('sb', 'antiga')
  setRemember(false)
  const s = authStorage()
  s.setItem('sb', 'nova')
  expect(sessionStorage.getItem('sb')).toBe('nova')
  expect(localStorage.getItem('sb')).toBeNull()
  expect(s.getItem('sb')).toBe('nova')
  s.removeItem('sb')
  expect(s.getItem('sb')).toBeNull()
})

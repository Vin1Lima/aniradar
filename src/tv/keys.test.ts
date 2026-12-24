// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createKeys, keyOf } from './keys'

const press = (keyCode: number) => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'keyCode', { value: keyCode })
  document.body.dispatchEvent(e)
  return e
}

it('conhece as teclas do controle da Samsung e as do teclado, para testar no PC', () => {
  expect([37, 38, 39, 40, 13, 10009, 27].map((k) => keyOf(k))).toEqual(['left', 'up', 'right', 'down', 'ok', 'back', 'back'])
  expect([10252, 415, 19, 413, 412, 417, 10233].map((k) => keyOf(k))).toEqual(['playpause', 'play', 'pause', 'stop', 'rewind', 'forward', 'next'])
  expect(keyOf(65)).toBeNull()
})

it('o último a pedir as teclas atende primeiro; o que ele não quer passa adiante', () => {
  const keys = createKeys()
  const stop = keys.listen()
  const base = vi.fn(() => true)
  const top = vi.fn((k: string) => k === 'back')
  keys.push(base)
  const off = keys.push(top)
  expect(press(10009).defaultPrevented).toBe(true)
  expect(base).not.toHaveBeenCalled()
  press(37)
  expect(base).toHaveBeenCalledWith('left', expect.anything())
  off()
  press(10009)
  expect(base).toHaveBeenCalledTimes(2)
  stop()
  press(10009)
  expect(base).toHaveBeenCalledTimes(2)
})

it('tecla que ninguém quis segue para a página (digitar num campo)', () => {
  const keys = createKeys()
  const stop = keys.listen()
  keys.push(() => false)
  expect(press(37).defaultPrevented).toBe(false)
  expect(press(65).defaultPrevented).toBe(false)
  stop()
})

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createService } from './service'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('já ligado: responde na hora, sem abrir de novo', async () => {
  const launch = vi.fn()
  const s = createService({ online: async () => true, launch })
  expect(await s.wake()).toBe(true)
  expect(launch).not.toHaveBeenCalled()
})

it('desligado: abre uma vez só, mesmo com dois pedidos juntos, e espera responder', async () => {
  let up = false
  const launch = vi.fn(async () => {
    setTimeout(() => (up = true), 2000)
  })
  const s = createService({ online: async () => up, launch })
  const both = Promise.all([s.wake(), s.wake()])
  await vi.advanceTimersByTimeAsync(4000)
  expect(await both).toEqual([true, true])
  expect(launch).toHaveBeenCalledTimes(1)
  // fechou sozinho por falta de uso: abre outra vez
  up = false
  const again = s.wake()
  await vi.advanceTimersByTimeAsync(4000)
  expect(await again).toBe(true)
  expect(launch).toHaveBeenCalledTimes(2)
})

it('a TV recusou abrir: não insiste e o app sabe que não há torrent', async () => {
  const launch = vi.fn(async () => {
    throw new Error('NotFoundError')
  })
  const s = createService({ online: async () => false, launch })
  expect(s.supported()).toBe(true)
  const first = s.wake()
  await vi.advanceTimersByTimeAsync(3000)
  expect(await first).toBe(false)
  expect(s.supported()).toBe(false)
})

it('a TV diz que deu erro, mas o serviço abriu: vale a resposta dele', async () => {
  let up = false
  const launch = vi.fn(async () => {
    setTimeout(() => (up = true), 800)
    throw new Error('já aberto')
  })
  const s = createService({ online: async () => up, launch })
  const first = s.wake()
  await vi.advanceTimersByTimeAsync(3000)
  expect(await first).toBe(true)
  expect(s.supported()).toBe(true)
})

it('abriu mas nunca respondeu: desiste no prazo, e tenta de novo na próxima', async () => {
  const launch = vi.fn(async () => {})
  const s = createService({ online: async () => false, launch, waitMs: 5000 })
  const first = s.wake()
  await vi.advanceTimersByTimeAsync(6000)
  expect(await first).toBe(false)
  expect(s.supported()).toBe(true)
  const second = s.wake()
  await vi.advanceTimersByTimeAsync(6000)
  await second
  expect(launch).toHaveBeenCalledTimes(2)
})

it('fora da TV (teste no PC) não há o que abrir: só pergunta', async () => {
  const s = createService({ online: async () => false, launch: null })
  expect(await s.wake()).toBe(false)
  expect(s.supported()).toBe(true)
})

it('a TV disse que recusou, mas o serviço apareceu bem depois: o torrent volta a valer', async () => {
  let up = false
  const launch = vi.fn(async () => {
    throw new Error('já aberto')
  })
  const s = createService({ online: async () => up, launch })
  const first = s.wake()
  await vi.advanceTimersByTimeAsync(3000)
  expect(await first).toBe(false)
  up = true
  expect(await s.wake()).toBe(true)
  expect(s.supported()).toBe(true)
})

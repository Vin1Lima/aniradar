import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { TorrentInfo } from './helper'
import { useStall } from './useStall'

const info = (downloadSpeed: number): TorrentInfo =>
  ({ ready: true, downloadSpeed, progress: 0.5, files: [] }) as unknown as TorrentInfo

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

type P = { i: TorrentInfo | null; started: boolean }

function setup(first: P) {
  const onStall = vi.fn()
  const hook = renderHook((p: P) => useStall(p.i, onStall, 1000, p.started, 5000), { initialProps: first })
  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
  return { onStall, hook, tick }
}

it('sem baixar nada, troca depois do tempo de espera', () => {
  const { onStall, tick } = setup({ i: null, started: false })
  tick(900)
  expect(onStall).not.toHaveBeenCalled()
  tick(700)
  expect(onStall).toHaveBeenCalledTimes(1)
  tick(5000)
  expect(onStall).toHaveBeenCalledTimes(1)
})

it('baixando, espera; se o download para antes de tocar, troca', () => {
  const { onStall, hook, tick } = setup({ i: info(500_000), started: false })
  for (let t = 0; t < 4; t++) {
    tick(500)
    hook.rerender({ i: info(500_000), started: false })
  }
  expect(onStall).not.toHaveBeenCalled()
  // o único peer saiu sem mandar o começo do arquivo
  hook.rerender({ i: info(0), started: false })
  tick(1600)
  expect(onStall).toHaveBeenCalledTimes(1)
})

it('baixando sem nunca começar a tocar, troca no tempo máximo', () => {
  const { onStall, hook, tick } = setup({ i: info(500_000), started: false })
  for (let t = 0; t < 9; t++) {
    tick(500)
    hook.rerender({ i: info(500_000), started: false })
  }
  expect(onStall).not.toHaveBeenCalled()
  for (let t = 0; t < 2; t++) {
    tick(500)
    hook.rerender({ i: info(500_000), started: false })
  }
  expect(onStall).toHaveBeenCalledTimes(1)
})

it('depois que o vídeo começou, nunca troca', () => {
  const { onStall, hook, tick } = setup({ i: info(500_000), started: false })
  tick(500)
  hook.rerender({ i: info(0), started: true })
  tick(10_000)
  expect(onStall).not.toHaveBeenCalled()
})

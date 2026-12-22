import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { writeKind } from './account/data'
import { onWrite } from './account/writes'
import { loadList, saveList, STORAGE_KEY } from './list'
import { RESUME_KEY, saveResume } from './resume'
import { useSeen } from './useSeen'
import { recordWatched } from './watched'

beforeEach(() => {
  localStorage.clear()
  saveList(localStorage, {
    1: { id: 1, title: 'Frieren', cover: '', status: 'WATCHING', progress: 4, score: null, totalEpisodes: 12, updatedAt: 1000 },
  })
  recordWatched({ id: 1, title: 'Frieren', cover: '' }, '5', 'Frieren — Ep 5')
})
const progress = () => loadList(localStorage)['1'].progress

it('terminar o vídeo atualiza a lista, uma vez só', () => {
  const written = vi.fn()
  const off = onWrite((k) => k === STORAGE_KEY && written())
  renderHook(() => useSeen())
  act(() => saveResume('Frieren — Ep 5', 700, 1440))
  expect(progress()).toBe(4)
  act(() => saveResume('Frieren — Ep 5', 1430, 1440))
  expect(progress()).toBe(5)
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: RESUME_KEY })))
  expect(written).toHaveBeenCalledTimes(1)
  off()
})

it('o que terminou antes de abrir o app também conta, e vai para a conta (que só ouve depois)', async () => {
  saveResume('Frieren — Ep 5', 1430, 1440)
  const written = vi.fn()
  renderHook(() => useSeen())
  const off = onWrite((k) => k === STORAGE_KEY && written())
  await act(() => new Promise((r) => setTimeout(r, 10)))
  expect(progress()).toBe(5)
  expect(written).toHaveBeenCalledTimes(1)
  off()
})

it('o fim que veio de outro aparelho muda a lista e a mudança vai para a conta', async () => {
  const written = vi.fn()
  const off = onWrite((k) => k === STORAGE_KEY && written())
  renderHook(() => useSeen())
  act(() => writeKind(localStorage, 'resume', { 'Frieren — Ep 5': { time: 0, duration: null, at: Date.now() + 5000, done: true } }))
  await act(() => new Promise((r) => setTimeout(r, 10)))
  expect(progress()).toBe(5)
  expect(written).toHaveBeenCalledTimes(1)
  off()
})

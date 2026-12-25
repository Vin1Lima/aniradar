import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { readStored, writeStored } from './stored'
import { useAsync } from './useAsync'

beforeEach(() => localStorage.clear())

const later = <T,>() => {
  let ok!: (v: T) => void
  let fail!: (e: Error) => void
  const promise = new Promise<T>((a, b) => {
    ok = a
    fail = b
  })
  return { promise, ok, fail }
}

it('sem nome para guardar: carrega e entrega', async () => {
  const { result } = renderHook(() => useAsync(async () => ['novo'], []))
  expect(result.current.data).toBeUndefined()
  await waitFor(() => expect(result.current.data).toEqual(['novo']))
  expect(readStored('qualquer')).toBeUndefined()
})

it('com nome: mostra já o que ficou guardado e troca pelo novo quando chega', async () => {
  writeStored('inicio:movie', ['guardado'])
  const load = later<string[]>()
  const { result } = renderHook(() => useAsync(() => load.promise, [], 'inicio:movie'))
  // na primeira pintura, sem esperar nada
  expect(result.current).toMatchObject({ data: ['guardado'], loading: true })
  await act(async () => load.ok(['novo']))
  expect(result.current).toMatchObject({ data: ['novo'], loading: false })
  expect(readStored('inicio:movie')).toEqual(['novo'])
})

it('sem internet, o guardado fica na tela em vez do erro; sem nada guardado, o erro aparece', async () => {
  writeStored('inicio:movie', ['guardado'])
  const a = later<string[]>()
  const kept = renderHook(() => useAsync(() => a.promise, [], 'inicio:movie'))
  await act(async () => a.fail(new Error('sem rede')))
  expect(kept.result.current).toMatchObject({ data: ['guardado'], loading: false })
  expect(kept.result.current.error).toBeUndefined()

  const b = later<string[]>()
  const empty = renderHook(() => useAsync(() => b.promise, [], 'inicio:series'))
  await act(async () => b.fail(new Error('sem rede')))
  expect(empty.result.current.error?.message).toBe('sem rede')
})

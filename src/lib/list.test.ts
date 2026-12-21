import { beforeEach, describe, expect, it } from 'vitest'
import {
  incrementProgress,
  loadList,
  progressLabel,
  removeEntry,
  saveList,
  upsertEntry,
  type AnimeList,
  type ListEntry,
} from './list'

const KEY = 'aniradar:list:v1'

function entry(over: Partial<ListEntry> = {}): ListEntry {
  return {
    id: 1,
    title: 'Frieren',
    cover: 'c.jpg',
    status: 'WATCHING',
    progress: 0,
    score: null,
    totalEpisodes: 12,
    updatedAt: 0,
    ...over,
  }
}

describe('loadList', () => {
  beforeEach(() => localStorage.clear())

  it('sem chave retorna lista vazia', () => {
    expect(loadList(localStorage)).toEqual({})
  })
  it('JSON inválido retorna lista vazia', () => {
    localStorage.setItem(KEY, '{oops')
    expect(loadList(localStorage)).toEqual({})
  })
  it('array em vez de objeto retorna lista vazia', () => {
    localStorage.setItem(KEY, '[1,2]')
    expect(loadList(localStorage)).toEqual({})
  })
  it('descarta entradas nulas ou com formato errado', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        1: null,
        2: { id: 2, status: 'WATCHING', progress: '3', title: 'x', cover: 'c' },
        3: { ...entry({ id: 3 }), title: { obj: true } },
        4: entry({ id: 5 }),
        6: entry({ id: 6 }),
      }),
    )
    expect(Object.keys(loadList(localStorage))).toEqual(['6'])
  })
  it('salva e carrega de volta', () => {
    const list: AnimeList = { 1: entry() }
    saveList(localStorage, list)
    expect(loadList(localStorage)).toEqual(list)
  })
})

describe('upsertEntry / removeEntry', () => {
  it('insere com updatedAt e não altera a lista original', () => {
    const original: AnimeList = {}
    const { updatedAt: _ignored, ...rest } = entry()
    const next = upsertEntry(original, rest, 99)
    expect(next[1].updatedAt).toBe(99)
    expect(original).toEqual({})
  })
  it('remove', () => {
    expect(removeEntry({ 1: entry() }, 1)).toEqual({})
  })
})

describe('incrementProgress', () => {
  it('último episódio marca como Completo', () => {
    const next = incrementProgress({ 1: entry({ progress: 11 }) }, 1, 5)
    expect(next[1].progress).toBe(12)
    expect(next[1].status).toBe('COMPLETED')
    expect(next[1].updatedAt).toBe(5)
  })
  it('não passa do total', () => {
    const next = incrementProgress({ 1: entry({ progress: 12, status: 'COMPLETED' }) }, 1)
    expect(next[1].progress).toBe(12)
  })
  it('sem total conhecido sobe sem limite e mantém status', () => {
    const next = incrementProgress({ 1: entry({ progress: 7, totalEpisodes: null }) }, 1)
    expect(next[1].progress).toBe(8)
    expect(next[1].status).toBe('WATCHING')
  })
  it('Planejo assistir vira Assistindo', () => {
    const next = incrementProgress({ 1: entry({ status: 'PLANNING' }) }, 1)
    expect(next[1].progress).toBe(1)
    expect(next[1].status).toBe('WATCHING')
  })
  it('id inexistente devolve a mesma lista', () => {
    const list = { 1: entry() }
    expect(incrementProgress(list, 2)).toBe(list)
  })
})

describe('progressLabel', () => {
  it('com total', () => expect(progressLabel(entry({ progress: 7 }))).toBe('Ep 7 de 12'))
  it('sem total', () => expect(progressLabel(entry({ progress: 7, totalEpisodes: null }))).toBe('Ep 7 de ?'))
})

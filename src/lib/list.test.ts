import { beforeEach, describe, expect, it } from 'vitest'
import {
  entryLink,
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

describe('filmes e séries na lista', () => {
  const movie = entry({ id: 'tt1160419', kind: 'movie', title: 'Duna', totalEpisodes: 1, status: 'PLANNING' })
  const series = entry({ id: 'tt0903747', kind: 'series', title: 'Breaking Bad', totalEpisodes: 62 })

  it('guardam pelo id do IMDb, junto dos animes', () => {
    localStorage.clear()
    saveList(localStorage, { 1: entry(), tt1160419: movie, tt0903747: series })
    const list = loadList(localStorage)
    expect(Object.keys(list).sort()).toEqual(['1', 'tt0903747', 'tt1160419'])
    expect(list.tt1160419.kind).toBe('movie')
  })

  it('descarta tipo desconhecido ou id que não é do IMDb', () => {
    localStorage.clear()
    localStorage.setItem(
      KEY,
      JSON.stringify({
        tt1: { ...movie, id: 'tt1', kind: 'game' },
        abc: { ...movie, id: 'abc' },
        tt2: { ...movie, id: 'tt3' },
      }),
    )
    expect(loadList(localStorage)).toEqual({})
  })

  it('+1 no filme marca como visto; na série conta episódios', () => {
    const list: AnimeList = { [movie.id]: movie, [series.id]: series }
    const after = incrementProgress(incrementProgress(list, 'tt1160419', 5), 'tt0903747', 5)
    expect(after.tt1160419.status).toBe('COMPLETED')
    expect(progressLabel(after.tt1160419)).toBe('Filme · visto')
    expect(after.tt0903747.progress).toBe(1)
    expect(removeEntry(after, 'tt1160419').tt1160419).toBeUndefined()
  })

  it('link de cada item', () => {
    expect(entryLink(entry())).toBe('/anime/1')
    expect(entryLink(movie)).toBe('/titulo/movie/tt1160419')
    expect(entryLink(series)).toBe('/titulo/series/tt0903747')
  })
})

describe('itens tirados da lista', () => {
  const raw = () => JSON.parse(localStorage.getItem('aniradar:list:v1')!) as Record<string, Record<string, unknown>>
  beforeEach(() => localStorage.clear())

  it('ficam marcados no armazenamento, sem aparecer na lista', () => {
    saveList(localStorage, { 1: entry() }, 1000)
    saveList(localStorage, removeEntry(loadList(localStorage), 1), 2000)
    expect(loadList(localStorage)).toEqual({})
    expect(raw()['1']).toEqual({ id: 1, deleted: true, updatedAt: 2000 })
    // a marca sobrevive a outras gravações
    saveList(localStorage, {}, 3000)
    expect(raw()['1'].updatedAt).toBe(2000)
  })

  it('voltar para a lista vale mais que a marca, mesmo com o relógio atrasado', () => {
    localStorage.setItem('aniradar:list:v1', JSON.stringify({ 1: { id: 1, deleted: true, updatedAt: 9000 } }))
    saveList(localStorage, { 1: { ...entry(), updatedAt: 5000 } }, 5000)
    expect(loadList(localStorage)['1'].updatedAt).toBe(9001)
  })

  it('marcas com mais de 90 dias saem', () => {
    localStorage.setItem('aniradar:list:v1', JSON.stringify({ 1: { id: 1, deleted: true, updatedAt: 0 } }))
    saveList(localStorage, {}, 91 * 24 * 3600_000)
    expect(raw()).toEqual({})
  })
})

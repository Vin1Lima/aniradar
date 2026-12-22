import { expect, it } from 'vitest'
import type { AnimeList, ListEntry } from './list'
import { applySeen, episodeSeen } from './seen'
import type { Watched } from './watched'

const entry = (over: Partial<ListEntry> = {}): ListEntry => ({
  id: 1, title: 'Frieren', cover: '', status: 'WATCHING', progress: 4, score: null, totalEpisodes: 12, updatedAt: 1000, ...over,
})
const list = (e: ListEntry): AnimeList => ({ [String(e.id)]: e })
const watched = (episode: string, over: Partial<Watched> = {}) => {
  const w: Watched = { id: 1, title: 'Frieren', cover: '', episode, resumeKey: 'k', at: 1500, ...over }
  return { [String(w.id)]: w }
}
const films = (id: string, at = 1500) => new Map([['Duna', { id, at }]])
const ended = (at: number, key = 'k') => (k: string) => (k === key ? at : undefined)

it('terminar o episódio 5 leva a lista para 5', () => {
  expect(applySeen(list(entry()), watched('5'), ended(2000))['1']).toMatchObject({ progress: 5, status: 'WATCHING', updatedAt: 2000 })
})

it('o último episódio completa', () => {
  expect(applySeen(list(entry({ progress: 11 })), watched('12'), ended(2000))['1']).toMatchObject({ progress: 12, status: 'COMPLETED' })
})

it('planejado e pausado passam para assistindo', () => {
  for (const status of ['PLANNING', 'PAUSED'] as const) {
    expect(applySeen(list(entry({ status })), watched('5'), ended(2000))['1']).toMatchObject({ progress: 5, status: 'WATCHING' })
  }
})

it('completo e largado não mudam', () => {
  for (const status of ['COMPLETED', 'DROPPED'] as const) {
    const l = list(entry({ status }))
    expect(applySeen(l, watched('5'), ended(2000))).toBe(l)
  }
})

it('rever um episódio antigo não mexe na lista', () => {
  const l = list(entry({ progress: 10 }))
  expect(applySeen(l, watched('3'), ended(2000))).toBe(l)
})

it('correção manual depois do fim fica', () => {
  const l = list(entry({ progress: 2, updatedAt: 3000 }))
  expect(applySeen(l, watched('5'), ended(2000))).toBe(l)
})

it('sem ter terminado, nada muda', () => {
  const l = list(entry())
  expect(applySeen(l, watched('5'), () => undefined)).toBe(l)
})

it('série usa a contagem por todas as temporadas', () => {
  const e = entry({ id: 'tt1', kind: 'series', totalEpisodes: 62 })
  const w = { id: 'tt1', kind: 'series' as const }
  expect(applySeen(list(e), watched('2:5', { ...w, ordinal: 15 }), ended(2000)).tt1).toMatchObject({ progress: 15, kind: 'series' })
  const l = list(e)
  expect(applySeen(l, watched('2:5', w), ended(2000))).toBe(l)
})

it('temporada nova: a série completa volta a andar, com o total de agora', () => {
  const e = entry({ id: 'tt1', kind: 'series', status: 'COMPLETED', progress: 10, totalEpisodes: 10 })
  const w = (ordinal: number, total?: number) => watched('2:1', { id: 'tt1', kind: 'series', ordinal, ...(total ? { total } : {}) })
  expect(applySeen(list(e), w(11, 20), ended(2000)).tt1).toMatchObject({ progress: 11, status: 'WATCHING', totalEpisodes: 20 })
  // registro de antes, sem o total: não inventa que acabou
  expect(applySeen(list({ ...e, status: 'WATCHING', progress: 3 }), w(11), ended(2000)).tt1).toMatchObject({ progress: 11, status: 'WATCHING', totalEpisodes: null })
  // terminar a primeira temporada não completa a série que já tem a segunda
  expect(applySeen(list({ ...e, status: 'WATCHING', progress: 9 }), w(10, 20), ended(2000)).tt1).toMatchObject({ progress: 10, status: 'WATCHING', totalEpisodes: 20 })
  // rever a série completa não muda nada
  const l = list({ ...e, progress: 0 })
  expect(applySeen(l, w(3, 10), ended(2000))).toBe(l)
})

it('duas séries com o mesmo nome: anda só a que tocou por último', () => {
  const show = (id: string) => entry({ id, kind: 'series', title: 'Shameless', progress: 0, totalEpisodes: 100 })
  const w = { ...watched('1:1', { id: 'tt1', kind: 'series', ordinal: 1, at: 1100 }), ...watched('1:1', { id: 'tt2', kind: 'series', ordinal: 1, at: 1500 }) }
  const next = applySeen({ tt1: show('tt1'), tt2: show('tt2') }, w, ended(2000))
  expect([next.tt1.progress, next.tt2.progress]).toEqual([0, 1])
})

it('filme terminado fica visto', () => {
  const e = entry({ id: 'tt9', kind: 'movie', title: 'Duna', status: 'PLANNING', progress: 0, totalEpisodes: 1 })
  expect(applySeen(list(e), {}, ended(2000, 'Duna'), films('tt9')).tt9).toMatchObject({ progress: 1, status: 'COMPLETED', updatedAt: 2000 })
})

it('outro filme com o mesmo nome não conta', () => {
  const l = list(entry({ id: 'tt9', kind: 'movie', title: 'Duna', status: 'PLANNING', progress: 0, totalEpisodes: 1 }))
  expect(applySeen(l, {}, ended(2000, 'Duna'), films('tt1984'))).toBe(l)
  // sem saber qual tocou (outro aparelho): a lista dele é que traz a mudança
  expect(applySeen(l, {}, ended(2000, 'Duna'))).toBe(l)
  // começou agora, e o fim guardado é o do outro
  expect(applySeen(l, {}, ended(2000, 'Duna'), films('tt9', 2500))).toBe(l)
})

it('dois filmes com o mesmo nome: muda o que tocou', () => {
  const film = (id: string) => entry({ id, kind: 'movie', title: 'Duna', status: 'PLANNING', progress: 0, totalEpisodes: 1 })
  const l: AnimeList = { tt8: film('tt8'), tt9: film('tt9') }
  const next = applySeen(l, {}, ended(2000, 'Duna'), films('tt8'))
  expect([next.tt8.status, next.tt9.status]).toEqual(['COMPLETED', 'PLANNING'])
})

it('fora da lista não entra', () => {
  const l: AnimeList = {}
  expect(applySeen(l, watched('5'), ended(2000))).toBe(l)
})

it('episódio visto: pela contagem da lista ou por ter terminado', () => {
  expect(episodeSeen(entry(), 4, false)).toBe(true)
  expect(episodeSeen(entry(), 5, false)).toBe(false)
  expect(episodeSeen(entry(), 5, true)).toBe(true)
  expect(episodeSeen(undefined, 1, false)).toBe(false)
  expect(episodeSeen(entry(), undefined, false)).toBe(false)
})

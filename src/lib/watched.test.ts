import { beforeEach, expect, it } from 'vitest'
import type { AnimeList, ListEntry } from './list'
import { resumeLeft, saveResume } from './resume'
import {
  continueItems,
  episodeText,
  hideWatched,
  loadWatched,
  recordWatched,
  WATCHED_KEY,
  type WatchedShow,
} from './watched'

beforeEach(() => localStorage.clear())

const frieren: WatchedShow = { id: 154587, title: 'Frieren', cover: 'f.jpg' }
const dark: WatchedShow = { id: 'tt5753856', kind: 'series', title: 'Dark', cover: 'd.jpg' }
const none = () => undefined

it('grava o último episódio de cada título', () => {
  recordWatched(frieren, '4', 'Frieren — Ep 4', localStorage, 1000)
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 2000)
  recordWatched(dark, '2:3', 'Dark — T2E3', localStorage, 1500)
  const all = loadWatched(localStorage)
  expect(Object.keys(all)).toHaveLength(2)
  expect(all['154587']).toMatchObject({ episode: '5', resumeKey: 'Frieren — Ep 5', at: 2000, title: 'Frieren' })
  expect(all['tt5753856']).toMatchObject({ kind: 'series', episode: '2:3' })
})

it('o × esconde e outro episódio mostra de novo', () => {
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 1000)
  hideWatched(154587, localStorage, 2000)
  expect(loadWatched(localStorage)['154587']).toMatchObject({ hidden: true, at: 2000 })
  expect(continueItems(loadWatched(localStorage), {}, none)).toEqual([])
  recordWatched(frieren, '6', 'Frieren — Ep 6', localStorage, 3000)
  expect(loadWatched(localStorage)['154587'].hidden).toBeFalsy()
})

it('registro quebrado ou item sem campos não atrapalha', () => {
  localStorage.setItem(WATCHED_KEY, '{nada')
  expect(loadWatched(localStorage)).toEqual({})
  localStorage.setItem(WATCHED_KEY, JSON.stringify({ a: { title: 'x' }, b: 5, '1': { id: 1, title: 'Ok', cover: '', episode: '2', resumeKey: 'k', at: 1 } }))
  expect(Object.keys(loadWatched(localStorage))).toEqual(['1'])
  localStorage.setItem(WATCHED_KEY, '[1,2]')
  expect(loadWatched(localStorage)).toEqual({})
})

it('texto do episódio de anime e de série', () => {
  expect(episodeText('5')).toBe('Ep 5')
  expect(episodeText('2:5')).toBe('T2 · Ep 5')
})

it('mais recente primeiro, no máximo 20', () => {
  for (let i = 1; i <= 25; i++) recordWatched({ id: i, title: `A${i}`, cover: '' }, '1', `A${i} — Ep 1`, localStorage, i)
  const items = continueItems(loadWatched(localStorage), {}, none)
  expect(items).toHaveLength(20)
  expect(items[0]).toMatchObject({ title: 'A25', to: '/anime/25?ep=1', subtitle: 'Ep 1', removable: true })
  expect(items[19].title).toBe('A6')
})

it('série leva para a página da série', () => {
  recordWatched(dark, '2:3', 'Dark — T2E3', localStorage, 1)
  expect(continueItems(loadWatched(localStorage), {}, none)[0]).toMatchObject({ to: '/titulo/series/tt5753856?ep=2%3A3', subtitle: 'T2 · Ep 3' })
})

const entry = (id: number | string, status: ListEntry['status'], updatedAt: number, extra: Partial<ListEntry> = {}): ListEntry => ({
  id,
  title: `L${id}`,
  cover: 'l.jpg',
  status,
  progress: 3,
  score: null,
  totalEpisodes: 12,
  updatedAt,
  ...extra,
})

it('a lista "Assistindo" vem depois, sem repetir quem já está', () => {
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 1000)
  const list: AnimeList = {
    '154587': entry(154587, 'WATCHING', 10),
    '7': entry(7, 'WATCHING', 20),
    '8': entry(8, 'PLANNING', 30),
  }
  const items = continueItems(loadWatched(localStorage), list, none)
  expect(items.map((i) => i.title)).toEqual(['Frieren', 'L7'])
  expect(items[0]).toMatchObject({ subtitle: 'Ep 5', listId: 154587, removable: true })
  expect(items[1]).toMatchObject({ to: '/anime/7', subtitle: 'Ep 3 de 12', listId: 7, removable: false })
})

it('episódio parado no meio mostra quanto falta', () => {
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 1000)
  saveResume('Frieren — Ep 5', 700, 1440)
  const items = continueItems(loadWatched(localStorage), {}, (k) => resumeLeft(k))
  expect(items[0].subtitle).toBe('Ep 5 · faltam 12 min')
})

it('quanto falta: nada quando não há posição ou duração', () => {
  expect(resumeLeft('nada')).toBeUndefined()
  saveResume('sem duração', 700, null)
  expect(resumeLeft('sem duração')).toBeUndefined()
  saveResume('x', 100, 130)
  expect(resumeLeft('x')).toBe(30)
})

it('o × também tira da linha o título que está "Assistindo" na lista', () => {
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 1000)
  hideWatched(154587, localStorage, 2000)
  const list: AnimeList = { '154587': entry(154587, 'WATCHING', 10), '7': entry(7, 'WATCHING', 20) }
  expect(continueItems(loadWatched(localStorage), list, none).map((i) => i.title)).toEqual(['L7'])
})

it('+1 na lista depois do episódio assistido: o cartão mostra o progresso da lista', () => {
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 1000)
  const list: AnimeList = { '154587': entry(154587, 'WATCHING', 3000, { progress: 6 }) }
  expect(continueItems(loadWatched(localStorage), list, none)[0]).toMatchObject({ title: 'Frieren', subtitle: 'Ep 6 de 12', removable: true })
})

it('um minuto: "falta 1 min"', () => {
  recordWatched(frieren, '5', 'Frieren — Ep 5', localStorage, 1000)
  saveResume('Frieren — Ep 5', 1000, 1060)
  expect(continueItems(loadWatched(localStorage), {}, (k) => resumeLeft(k))[0].subtitle).toBe('Ep 5 · falta 1 min')
})

it('guarda a contagem do episódio da série', () => {
  recordWatched(dark, '2:3', 'Dark — T2E3', localStorage, 1000, 13)
  expect(loadWatched(localStorage)['tt5753856'].ordinal).toBe(13)
  recordWatched(frieren, '5', 'k', localStorage, 1000)
  expect(loadWatched(localStorage)['154587']).not.toHaveProperty('ordinal')
})

it('série terminada continua mostrando a temporada; com o +1 depois, a contagem da lista', () => {
  recordWatched(dark, '2:3', 'Dark — T2E3', localStorage, 1000, 13)
  const e = (progress: number): AnimeList => ({
    tt5753856: { id: 'tt5753856', kind: 'series', title: 'Dark', cover: '', status: 'WATCHING', progress, score: null, totalEpisodes: 26, updatedAt: 2000 },
  })
  expect(continueItems(loadWatched(localStorage), e(13), none)[0].subtitle).toBe('T2 · Ep 3')
  expect(continueItems(loadWatched(localStorage), e(14), none)[0].subtitle).toBe('Ep 14 de 26')
})

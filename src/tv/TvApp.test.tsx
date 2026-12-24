// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearCache } from '../api/anilist'
import type { DesktopBridge } from '../lib/desktop'
import { INITIAL_STATE } from '../lib/playerState'
import { createTvBridge } from './bridge'
import { createFocus } from './focus'
import { createKeys } from './keys'
import type { Tv } from './tv'
import TvApp from './TvApp'

const press = async (keyCode: number) => {
  await act(async () => {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'keyCode', { value: keyCode })
    ;(document.activeElement ?? document.body).dispatchEvent(e)
    await new Promise((r) => setTimeout(r, 30))
  })
}
const OK = 13
const BACK = 10009
const DOWN = 40
let tv: Tv
let off = () => {}

function start() {
  const player = { get: () => ({ state: INITIAL_STATE, lines: { top: [], bottom: [] } }), subscribe: () => () => {}, open: vi.fn(), command: vi.fn(), close: vi.fn(), hide: vi.fn(), show: vi.fn() }
  const { bridge, store } = createTvBridge(() => player, { wake: async () => true, supported: () => true, problem: () => null }, 'http://127.0.0.1:8787')
  window.aniradar = bridge as DesktopBridge
  const keys = createKeys()
  // uma coluna só: descer vai para o próximo na ordem da página
  const rect = (el: Element) => {
    const top = Array.prototype.indexOf.call(document.querySelectorAll('*'), el) * 50
    const left = el.closest('[data-zone="nav"]') ? 0 : 300
    return { left, top, right: left + 200, bottom: top + 40, width: 200, height: 40 }
  }
  tv = { store, keys, focus: createFocus({ rect, size: () => ({ width: 1920, height: 100_000 }) }), awake: vi.fn(), exit: vi.fn() }
  off = keys.listen()
  return render(<TvApp tv={tv} />)
}

const media = (id: number, title: string) => ({
  id, idMal: null, title: { romaji: title, english: null, native: null }, coverImage: { large: 'c.jpg', extraLarge: 'c.jpg', color: null },
  bannerImage: null, description: '', episodes: 12, averageScore: 80, genres: [], seasonYear: 2026, format: 'TV', status: 'RELEASING',
  externalLinks: [], streamingEpisodes: [], studios: { nodes: [] }, nextAiringEpisode: null, trailer: null, synonyms: [], season: null,
})

beforeEach(() => {
  localStorage.clear()
  clearCache()
  window.location.hash = '#/'
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).includes('anilist')) {
      const search = JSON.parse(String(init!.body)).variables?.search
      return new Response(JSON.stringify({ data: { Page: { pageInfo: { hasNextPage: false, total: 1 }, media: [media(1, search ? `Achado ${search}` : 'Anime da vez')] } } }))
    }
    const type = String(url).includes('/movie/') ? 'movie' : 'series'
    return new Response(JSON.stringify({ metas: [{ id: type === 'movie' ? 'tt1' : 'tt2', type, name: type === 'movie' ? 'Um filme' : 'Uma série', poster: 'p.jpg' }] }))
  })
})
afterEach(() => {
  off()
  delete window.aniradar
  vi.unstubAllGlobals()
})

it('abre com o menu da TV e o foco já na página', async () => {
  start()
  const nav = screen.getByRole('navigation')
  expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Início', 'Buscar', 'Animes', 'Filmes', 'Séries', 'Minha lista', 'Ajustes'])
  await screen.findAllByText('Um filme')
  await act(async () => void (await new Promise((r) => setTimeout(r, 50))))
  expect(document.activeElement!.closest('[data-zone="main"]')).not.toBeNull()
})

it('Voltar no Início pergunta antes de sair; "Ficar" fecha a pergunta', async () => {
  start()
  await screen.findAllByText('Um filme')
  await press(BACK)
  const ask = screen.getByRole('dialog', { name: 'Sair do ViStream?' })
  expect(within(ask).getByText('Continuar aqui')).toHaveFocus()
  await press(OK)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(tv.exit).not.toHaveBeenCalled()
  await press(BACK)
  await press(DOWN)
  await press(OK)
  expect(tv.exit).toHaveBeenCalled()
})

it('Voltar em outra página volta, sem perguntar', async () => {
  window.location.hash = '#/ajustes'
  start()
  await screen.findByText('Preferir dublado em português')
  await press(BACK)
  expect(window.location.hash).toBe('#/')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('a busca procura animes, filmes e séries de uma vez', async () => {
  window.location.hash = '#/busca?q=naruto'
  start()
  expect(await screen.findByText('Achado naruto')).toBeInTheDocument()
  expect(await screen.findByText('Um filme')).toBeInTheDocument()
  expect(await screen.findByText('Uma série')).toBeInTheDocument()
})

it('o filtro abre uma lista grande, e a escolha vale', async () => {
  window.location.hash = '#/filmes'
  start()
  await screen.findByText('Um filme')
  const genre = screen.getByRole('combobox', { name: 'Gênero' }) as HTMLSelectElement
  act(() => genre.focus())
  await press(OK)
  const list = screen.getByRole('dialog', { name: 'Gênero' })
  expect(within(list).getByText('Todos os gêneros')).toHaveFocus()
  await press(DOWN)
  const name = document.activeElement!.textContent
  await press(OK)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(genre.selectedOptions[0].textContent).toBe(name)
  expect(window.location.hash).toContain('genero=')
  expect(genre).toHaveFocus()
})

it('sem internet avisa e some quando volta', async () => {
  start()
  await screen.findAllByText('Um filme')
  act(() => void window.dispatchEvent(new Event('offline')))
  expect(screen.getByText(/Sem internet/)).toBeInTheDocument()
  act(() => void window.dispatchEvent(new Event('online')))
  expect(screen.queryByText(/Sem internet/)).toBeNull()
})

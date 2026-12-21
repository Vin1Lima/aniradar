import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AniListEpisodeInfo } from '../api/anilist'
import type { MalAnime } from '../api/jikan'
import type { Episode, EpisodePage } from '../lib/episodes'

const api = vi.hoisted(() => ({
  getMalEpisodes: vi.fn<(id: number, page: number, opts?: { force?: boolean }) => Promise<EpisodePage>>(),
  getMalAnime: vi.fn<(id: number) => Promise<MalAnime>>(),
  getKitsuEpisodes: vi.fn<(idMal: number, page: number) => Promise<EpisodePage>>(),
  getAniListEpisodeInfo: vi.fn<(id: number) => Promise<AniListEpisodeInfo>>(),
}))
vi.mock('../api/jikan', async (orig) => ({
  ...(await orig<typeof import('../api/jikan')>()),
  getMalEpisodes: api.getMalEpisodes,
  getMalAnime: api.getMalAnime,
}))
vi.mock('../api/kitsu', () => ({ getKitsuEpisodes: api.getKitsuEpisodes }))
vi.mock('../api/anilist', async (orig) => ({
  ...(await orig<typeof import('../api/anilist')>()),
  getAniListEpisodeInfo: api.getAniListEpisodeInfo,
}))

const helper = vi.hoisted(() => ({
  helperOnline: vi.fn<() => Promise<boolean>>(),
  loadFeedXml: vi.fn<(url: string) => Promise<string>>(),
  addTorrent: vi.fn<(input: unknown) => Promise<string>>(),
  removeTorrent: vi.fn<(hash: string) => Promise<void>>(),
}))
vi.mock('../lib/helper', () => ({
  ...helper,
  torrentInfo: () => new Promise(() => {}),
  streamUrl: (hash: string, index: number) => `http://helper/stream/${hash}/${index}`,
}))

import EpisodeList from './EpisodeList'
import MalScore from './MalScore'

const ep = (n: number, extra: Partial<Episode> = {}): Episode => ({
  number: n,
  title: `Episódio ${n}`,
  altTitle: null,
  aired: null,
  filler: false,
  recap: false,
  thumbnail: null,
  ...extra,
})
const page = (episodes: Episode[], hasNextPage = false) => ({ episodes, hasNextPage })
const media = (over: Partial<{ id: number; idMal: number | null; episodes: number | null }> = {}) => ({
  id: 1,
  idMal: 52991,
  episodes: 28,
  nextAiringEpisode: null,
  ...over,
})
const offline = () => Promise.reject(new Error('offline'))

beforeEach(() => {
  localStorage.clear()
  HTMLMediaElement.prototype.load = vi.fn()
  HTMLMediaElement.prototype.pause = vi.fn()
  for (const fn of Object.values(helper)) fn.mockReset()
  helper.helperOnline.mockResolvedValue(true)
  helper.removeTorrent.mockResolvedValue()
  for (const fn of Object.values(api)) fn.mockReset()
  api.getAniListEpisodeInfo.mockResolvedValue({ official: [], aired: [] })
  api.getKitsuEpisodes.mockResolvedValue(page([]))
})

it('usa o MyAnimeList quando ele responde, com data, romaji e etiquetas', async () => {
  api.getMalEpisodes.mockResolvedValue(
    page([
      ep(1, { title: 'Fim da jornada', altTitle: 'Tabi no Owari', aired: '2023-09-29T00:00:00+00:00' }),
      ep(2, { filler: true, recap: true }),
    ]),
  )
  render(<EpisodeList media={media()} />)
  expect(await screen.findByText('Fim da jornada')).toBeInTheDocument()
  expect(screen.getByText('Tabi no Owari')).toBeInTheDocument()
  expect(screen.getByText('29/09/2023')).toBeInTheDocument()
  expect(screen.getByText('Filler')).toBeInTheDocument()
  expect(screen.getByText('Recap')).toBeInTheDocument()
  expect(screen.getByText('Fonte: MyAnimeList')).toBeInTheDocument()
  expect(api.getMalEpisodes).toHaveBeenCalledWith(52991, 1, { force: false })
})

it('com o MyAnimeList fora do ar usa o Kitsu, com miniatura e data AAAA-MM-DD', async () => {
  api.getMalEpisodes.mockImplementation(offline)
  api.getKitsuEpisodes.mockResolvedValue(
    page([ep(1, { title: 'To You', aired: '2013-04-06', thumbnail: 'https://media.kitsu.app/1.jpg' })], true),
  )
  render(<EpisodeList media={media()} />)
  expect(await screen.findByText('To You')).toBeInTheDocument()
  expect(screen.getByText('06/04/2013')).toBeInTheDocument()
  expect(screen.getByText('Fonte: Kitsu')).toBeInTheDocument()
  expect(document.querySelector('.episode-thumb')).toHaveAttribute('src', 'https://media.kitsu.app/1.jpg')
  api.getKitsuEpisodes.mockResolvedValue(page([ep(21, { title: 'Vinte e um' })]))
  await userEvent.click(screen.getByRole('button', { name: 'Carregar mais episódios' }))
  expect(await screen.findByText('Vinte e um')).toBeInTheDocument()
  expect(api.getKitsuEpisodes).toHaveBeenLastCalledWith(52991, 2)
})

it('sem MAL nem Kitsu monta a lista pelo AniList, com link oficial em cada episódio', async () => {
  api.getMalEpisodes.mockImplementation(offline)
  api.getKitsuEpisodes.mockImplementation(offline)
  api.getAniListEpisodeInfo.mockResolvedValue({
    official: [
      { title: 'Episode 1 - Cruelty', url: 'https://www.crunchyroll.com/watch/A1', site: 'Crunchyroll', thumbnail: null },
    ],
    aired: [],
  })
  render(<EpisodeList media={media({ episodes: 3 })} />)
  expect(await screen.findByText('Cruelty')).toBeInTheDocument()
  expect(screen.getByText('Episódio 3')).toBeInTheDocument()
  expect(screen.getByText('Fonte: AniList')).toBeInTheDocument()
  const first = screen.getByText('Cruelty').closest('li')!
  expect(within(first).getByRole('link', { name: 'Assistir na Crunchyroll ↗' })).toHaveAttribute(
    'href',
    'https://www.crunchyroll.com/watch/A1',
  )
  expect(within(screen.getByText('Episódio 3').closest('li')!).queryByRole('link')).toBeNull()
})

it('o link oficial também aparece quando a lista vem do MyAnimeList', async () => {
  api.getMalEpisodes.mockResolvedValue(page([ep(1, { title: 'Fim da jornada' })]))
  api.getAniListEpisodeInfo.mockResolvedValue({
    official: [{ title: 'Episode 1 - The Journey', url: 'https://www.crunchyroll.com/watch/F1', site: 'Crunchyroll', thumbnail: null }],
    aired: [],
  })
  render(<EpisodeList media={media()} />)
  expect(await screen.findByRole('link', { name: 'Assistir na Crunchyroll ↗' })).toHaveAttribute(
    'href',
    'https://www.crunchyroll.com/watch/F1',
  )
})

it('sem número do MAL não chama MAL nem Kitsu', async () => {
  render(<EpisodeList media={media({ idMal: null, episodes: 2 })} />)
  expect(await screen.findByText('Episódio 2')).toBeInTheDocument()
  expect(api.getMalEpisodes).not.toHaveBeenCalled()
  expect(api.getKitsuEpisodes).not.toHaveBeenCalled()
})

it('quando nenhuma fonte responde, mostra o resumo e tenta de novo', async () => {
  api.getMalEpisodes.mockImplementationOnce(offline)
  api.getKitsuEpisodes.mockImplementationOnce(offline)
  render(<EpisodeList media={media({ episodes: null })} />)
  expect(await screen.findByText('Nenhuma fonte de episódios respondeu agora.')).toBeInTheDocument()
  expect(screen.getByText(/Número de episódios ainda não informado/)).toBeInTheDocument()
  api.getMalEpisodes.mockResolvedValue(page([ep(1)]))
  await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByText('Episódio 1')).toBeInTheDocument()
  expect(api.getMalEpisodes).toHaveBeenLastCalledWith(52991, 1, { force: true })
})

it('avisa quando nenhuma fonte tem a lista', async () => {
  api.getMalEpisodes.mockResolvedValue(page([]))
  render(<EpisodeList media={media({ episodes: null })} />)
  expect(await screen.findByText('Ainda não há lista de episódios para este anime.')).toBeInTheDocument()
})

it('MalScore mostra nota, ranking e membros', async () => {
  api.getMalAnime.mockResolvedValue({ malId: 5114, url: 'https://myanimelist.net/anime/5114/x', score: 9.1, scoredBy: 1, rank: 1, members: 3400000 })
  render(<MalScore idMal={5114} />)
  expect(await screen.findByText(/MAL ★ 9,1 · #1 · 3,4 mi membros/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Ver no MyAnimeList/ })).toHaveAttribute('href', 'https://myanimelist.net/anime/5114/x')
})

it('MalScore com falha mostra só o link', async () => {
  api.getMalAnime.mockImplementation(offline)
  render(<MalScore idMal={5114} />)
  expect(screen.getByRole('link', { name: /Ver no MyAnimeList/ })).toHaveAttribute('href', 'https://myanimelist.net/anime/5114')
  await new Promise((r) => setTimeout(r, 10))
  expect(screen.queryByText(/MAL ★/)).toBeNull()
})

const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10'
const FEED = `<rss version="2.0"><channel><title>Meu feed</title>
  <item><title>[SubsPlease] Sousou no Frieren - 02 (1080p) [AB12].mkv</title>
    <link>magnet:?xt=urn:btih:${HASH}&amp;dn=frieren02</link><seeders>40</seeders></item>
  <item><title>[Outro] Sousou no Frieren - 02 (720p)</title>
    <link>magnet:?xt=urn:btih:${'b'.repeat(40)}</link><seeders>3</seeders></item>
  <item><title>[SubsPlease] Outro Anime - 01 (1080p)</title>
    <link>magnet:?xt=urn:btih:${'c'.repeat(40)}</link></item>
</channel></rss>`
const titled = () => ({
  ...media(),
  title: { romaji: 'Sousou no Frieren', english: null, native: null },
  synonyms: ['Frieren'],
})

it('sem feed padrão explica onde marcar e não lê nada', async () => {
  api.getMalEpisodes.mockResolvedValue(page([ep(1)]))
  render(<EpisodeList media={titled()} />)
  expect(await screen.findByText('Episódio 1')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Torrents' })).toHaveAttribute('href', '#/torrents')
  expect(helper.loadFeedXml).not.toHaveBeenCalled()
})

it('busca no feed padrão (trocando {q}) e assiste o episódio com mais seeds', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValue(HASH)
  api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2)]))
  render(<EpisodeList media={titled()} />)

  expect(await screen.findByText(/Feed Meu feed: 1 episódio encontrado/)).toBeInTheDocument()
  expect(helper.loadFeedXml).toHaveBeenCalledWith('https://feeds.test/rss?q=Sousou%20no%20Frieren')
  expect(screen.queryByRole('button', { name: 'Assistir episódio 1 pelo torrent' })).toBeNull()

  await userEvent.click(screen.getByRole('button', { name: 'Assistir episódio 2 pelo torrent' }))
  expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: `magnet:?xt=urn:btih:${HASH}&dn=frieren02` })
  expect(await screen.findByLabelText('Player')).toBeInTheDocument()
  expect(screen.getByText(/Episódio 2 ·/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Parar' }))
  expect(helper.removeTorrent).toHaveBeenCalledWith(HASH)
  expect(screen.queryByLabelText('Player')).toBeNull()
})

it('com o ajudante desligado oferece abrir no cliente de torrent', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.helperOnline.mockResolvedValue(false)
  helper.loadFeedXml.mockResolvedValue(FEED)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  render(<EpisodeList media={titled()} />)
  expect(await screen.findByRole('link', { name: 'Abrir no cliente de torrent' })).toHaveAttribute(
    'href',
    `magnet:?xt=urn:btih:${HASH}&dn=frieren02`,
  )
  expect(screen.getByText(/Ligue o ajudante/)).toBeInTheDocument()
})

it('feed que falha mostra o erro e tenta de novo', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.loadFeedXml.mockRejectedValueOnce(new Error('fora do ar'))
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  render(<EpisodeList media={titled()} />)
  expect(await screen.findByText('Não consegui ler o seu feed: fora do ar')).toBeInTheDocument()
  helper.loadFeedXml.mockResolvedValue(FEED)
  await userEvent.click(screen.getAllByRole('button', { name: 'Tentar de novo' })[0])
  expect(await screen.findByRole('button', { name: 'Assistir episódio 2 pelo torrent' })).toBeInTheDocument()
})

it('sair da tela apaga o torrent que estava tocando', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValue(HASH)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  const { unmount } = render(<EpisodeList media={titled()} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 2 pelo torrent' }))
  await screen.findByLabelText('Player')
  unmount()
  expect(helper.removeTorrent).toHaveBeenCalledWith(HASH)
})

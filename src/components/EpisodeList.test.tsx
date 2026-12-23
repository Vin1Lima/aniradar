import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AniListEpisodeInfo } from '../api/anilist'
import type { MalAnime } from '../api/jikan'
import type { Episode, EpisodePage } from '../lib/episodes'

const api = vi.hoisted(() => ({
  getMalEpisodes: vi.fn<(id: number, page: number, opts?: { force?: boolean }) => Promise<EpisodePage>>(),
  getMalAnime: vi.fn<(id: number) => Promise<MalAnime>>(),
  getKitsuEpisodes: vi.fn<(idMal: number, page: number) => Promise<EpisodePage>>(),
  getAniListEpisodeInfo: vi.fn<(id: number) => Promise<AniListEpisodeInfo>>(),
  kitsuIdFromMal: vi.fn<(idMal: number) => Promise<string | null>>(),
}))
vi.mock('../api/jikan', async (orig) => ({
  ...(await orig<typeof import('../api/jikan')>()),
  getMalEpisodes: api.getMalEpisodes,
  getMalAnime: api.getMalAnime,
}))
vi.mock('../api/kitsu', () => ({ getKitsuEpisodes: api.getKitsuEpisodes, kitsuIdFromMal: api.kitsuIdFromMal }))
vi.mock('../api/anilist', async (orig) => ({
  ...(await orig<typeof import('../api/anilist')>()),
  getAniListEpisodeInfo: api.getAniListEpisodeInfo,
}))

const helper = vi.hoisted(() => ({
  helperOnline: vi.fn<() => Promise<boolean>>(),
  fetchFeedText: vi.fn<(url: string) => Promise<string>>(),
  loadFeedXml: vi.fn<(url: string) => Promise<string>>(),
  addTorrent: vi.fn<(input: unknown) => Promise<string>>(),
  removeTorrent: vi.fn<(hash: string) => Promise<void>>(),
}))
vi.mock('../lib/helper', () => ({
  ...helper,
  torrentInfo: () => new Promise(() => {}),
  streamUrl: (hash: string, index: number) => `http://helper/stream/${hash}/${index}`,
}))

// a Erai-raws (fonte embutida) fica desligada nos testes, menos no que é sobre ela
const builtIn = vi.hoisted(() => ({ on: false }))
vi.mock('../lib/addons', async (orig) => {
  const real = await orig<typeof import('../lib/addons')>()
  return { ...real, withBuiltInAddons: (list: import('../lib/addons').Addon[]) => (builtIn.on ? real.withBuiltInAddons(list) : list) }
})

import { saveResume } from '../lib/resume'
import { clearSourcesCache } from '../lib/sources'
import { loadList, saveList } from '../lib/list'
import { continueItems, loadWatched, recordWatched } from '../lib/watched'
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
  builtIn.on = false
  localStorage.clear()
  clearSourcesCache()
  vi.useRealTimers()
  vi.unstubAllGlobals()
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

it('Assistir escolhe sozinho a melhor versão do feed e toca; a lista mostra a nota', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValue(HASH)
  api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2)]))
  render(<EpisodeList media={titled()} />)

  expect(await screen.findByText(/Feed Meu feed: 1 episódio encontrado/)).toBeInTheDocument()
  expect(helper.loadFeedXml).toHaveBeenCalledWith('https://feeds.test/rss?q=Sousou%20no%20Frieren')
  expect(screen.queryByRole('button', { name: 'Assistir episódio 1' })).toBeNull()

  await userEvent.click(screen.getByRole('button', { name: 'Assistir episódio 2' }))
  // 40 seeds ganha de 3 seeds
  expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: `magnet:?xt=urn:btih:${HASH}&dn=frieren02` })
  expect(await screen.findByLabelText('Player')).toBeInTheDocument()
  expect(screen.getByText('Sousou no Frieren — Ep 2')).toBeInTheDocument()
  expect(screen.getByText(/Escolhida:/)).toHaveTextContent('40 seeds · 1080p')

  await userEvent.click(screen.getByRole('button', { name: 'Escolher outra versão' }))
  const rows = within(screen.getByLabelText('Versões do episódio 2')).getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('★ Melhor')
  expect(rows[0]).toHaveTextContent('Tocando')
  expect(rows[1]).toHaveTextContent('[Outro]')

  await userEvent.click(screen.getByRole('button', { name: 'Parar' }))
  expect(helper.removeTorrent).toHaveBeenCalledWith(HASH)
  expect(screen.queryByLabelText('Player')).toBeNull()
})

it('no app, pede os trechos de pular só pelo número do MAL', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
  window.aniradar = {
    desktop: true,
    helperUrl: 'http://h',
    mpv: {
      status: async () => ({ found: true }),
      choose: async () => ({ found: true }),
      prepare: async () => {},
      play: async () => {},
      parts: async () => {},
      stop: async () => {},
      show: async () => {},
      onEvent: () => () => {},
    },
    player: null as never,
  }
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValue(HASH)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  const fetchMock = vi.fn(async (_url: string) => new Response('{}', { status: 404 }))
  vi.stubGlobal('fetch', fetchMock)
  try {
    render(<EpisodeList media={titled()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 2' }))
    await screen.findByLabelText('Player')
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([expect.stringContaining('/skip-times/52991/2?')])
  } finally {
    vi.unstubAllGlobals()
    delete window.aniradar
  }
})

it('versão que não acha peers é trocada sozinha pela próxima', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValueOnce(HASH).mockResolvedValueOnce('b'.repeat(40))
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  render(<EpisodeList media={titled()} />)
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  await user.click(await screen.findByRole('button', { name: 'Assistir episódio 2' }))
  await screen.findByLabelText('Player')
  expect(helper.addTorrent).toHaveBeenCalledTimes(1)

  // o torrentInfo do teste nunca responde: nada baixa
  await act(async () => {
    vi.advanceTimersByTime(46_000)
  })
  expect(await screen.findByText(/não começou a tocar\. Tentando a próxima: “\[Outro\] Sousou no Frieren - 02 \(720p\)”/)).toBeInTheDocument()
  expect(helper.addTorrent).toHaveBeenLastCalledWith({ magnet: `magnet:?xt=urn:btih:${'b'.repeat(40)}` })

  // a última também trava: avisa e abre a lista
  await act(async () => {
    vi.advanceTimersByTime(46_000)
  })
  expect(await screen.findByText(/Nenhuma das versões começou a tocar/)).toBeInTheDocument()
  expect(screen.getByLabelText('Versões do episódio 2')).toBeInTheDocument()
  expect(screen.queryByLabelText('Player')).toBeNull()
})

it('escolha manual na lista toca a versão escolhida', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValue('b'.repeat(40))
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  render(<EpisodeList media={titled()} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Ver versões do episódio 2' }))
  const row = (await screen.findByText(/\[Outro\]/)).closest('li')!
  await userEvent.click(within(row).getByRole('button', { name: /^Assistir/ }))
  expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: `magnet:?xt=urn:btih:${'b'.repeat(40)}` })
  expect(await screen.findByLabelText('Player')).toBeInTheDocument()
})

it('com o ajudante desligado oferece abrir no cliente de torrent', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.helperOnline.mockResolvedValue(false)
  helper.loadFeedXml.mockResolvedValue(FEED)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  render(<EpisodeList media={titled()} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 2' }))
  expect((await screen.findAllByRole('link', { name: 'Abrir no cliente de torrent' }))[0]).toHaveAttribute(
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
  expect(await screen.findByRole('button', { name: 'Assistir episódio 2' })).toBeInTheDocument()
})

it('sair da tela apaga o torrent que estava tocando', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.loadFeedXml.mockResolvedValue(FEED)
  helper.addTorrent.mockResolvedValue(HASH)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  const { unmount } = render(<EpisodeList media={titled()} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 2' }))
  await screen.findByLabelText('Player')
  unmount()
  expect(helper.removeTorrent).toHaveBeenCalledWith(HASH)
})

it('junta as versões dos add-ons do Stremio, pelo número do Kitsu, com o arquivo certo do pacote', async () => {
  localStorage.setItem(
    'aniradar:addons:v1',
    JSON.stringify([{ id: 't', name: 'Torrentio', manifestUrl: 'https://t.test/manifest.json', base: 'https://t.test' }]),
  )
  api.kitsuIdFromMal.mockResolvedValue('46474')
  const streams = {
    streams: [
      {
        name: 'Torrentio',
        title: '[Pack] Frieren S1 1080p\n[Pack] Frieren - 02.mkv\n👤 90 💾 1.2 GB',
        infoHash: 'd'.repeat(40),
        fileIdx: 3,
      },
    ],
  }
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(streams)))
  vi.stubGlobal('fetch', fetchMock)
  helper.addTorrent.mockResolvedValue('d'.repeat(40))
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  try {
    render(<EpisodeList media={titled()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver versões do episódio 2' }))
    const row = (await screen.findByText(/\[Pack\] Frieren S1 1080p/)).closest('li')!
    expect(row).toHaveTextContent('👤 90 💾 1.2 GB')
    expect(fetchMock).toHaveBeenCalledWith('https://t.test/stream/series/kitsu:46474:2.json', expect.anything())
    expect(api.kitsuIdFromMal).toHaveBeenCalledWith(52991)
    await userEvent.click(within(row).getByRole('button', { name: /^Assistir/ }))
    expect(helper.addTorrent.mock.calls[0][0]).toEqual({ magnet: expect.stringContaining('d'.repeat(40)) })
    expect(await screen.findByLabelText('Player')).toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('a Erai-raws entra sozinha como fonte dos animes, pelo número do MAL (mesmo sem o anime no Kitsu)', async () => {
  builtIn.on = true
  api.kitsuIdFromMal.mockResolvedValue(null)
  const streams = {
    streams: [
      {
        name: 'Erai-raws\n1080p',
        title: '[Erai-raws] Sousou no Frieren - 02 [1080p][MultiSub]\n💾 1.40 GB',
        infoHash: 'e'.repeat(40),
      },
    ],
  }
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(streams)))
  vi.stubGlobal('fetch', fetchMock)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  try {
    render(<EpisodeList media={titled()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver versões do episódio 2' }))
    expect(await screen.findByText(/\[Erai-raws\] Sousou no Frieren - 02/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:7010/stream/series/mal:52991:2.json', expect.anything())
    expect(screen.queryByText(/falta o número deste vídeo/)).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('Erai-raws desligada não aparece como falha', async () => {
  builtIn.on = true
  api.kitsuIdFromMal.mockResolvedValue('46474')
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
  helper.helperOnline.mockResolvedValue(false)
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  try {
    render(<EpisodeList media={titled()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver versões do episódio 2' }))
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(screen.queryByText('Erai-raws não respondeu agora.')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('add-on que falha avisa sem esconder o feed', async () => {
  localStorage.setItem(
    'aniradar:addons:v1',
    JSON.stringify([{ id: 't', name: 'Torrentio', manifestUrl: 'https://t.test/manifest.json', base: 'https://t.test' }]),
  )
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss')
  helper.loadFeedXml.mockResolvedValue(FEED)
  api.kitsuIdFromMal.mockResolvedValue('46474')
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
  helper.helperOnline.mockResolvedValue(true)
  helper.fetchFeedText.mockRejectedValue(new Error('fora'))
  api.getMalEpisodes.mockResolvedValue(page([ep(2)]))
  try {
    render(<EpisodeList media={titled()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver versões do episódio 2' }))
    expect(await screen.findByText('Torrentio não respondeu agora.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Assistir \[/ })).toHaveLength(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

describe('anime com continuação de nome parecido (Bleach)', () => {
  const HASHES = { right: 'c'.repeat(40), sequel: 'd'.repeat(40) }
  const bleach = () => ({
    ...titled(),
    idMal: 269,
    episodes: 366,
    title: { romaji: 'BLEACH', english: 'Bleach', native: 'BLEACH' },
    synonyms: [],
  })
  const streams = {
    streams: [
      { title: 'Bleach 1080p\n[WF] BLEACH꞉ Sennen Kessen-hen - 01 [BD 1080p x265].mkv\n👤 900 💾 1.04 GB\nDual Audio / 🇵🇹', infoHash: HASHES.sequel, fileIdx: 6 },
      { title: '[Judas] Bleach 001-055 [BD 1080p]\n[Judas] Bleach - 001.mkv\n👤 5 💾 179.77 MB', infoHash: HASHES.right, fileIdx: 38 },
    ],
  }
  beforeEach(() => {
    localStorage.setItem(
      'aniradar:addons:v1',
      JSON.stringify([{ id: 't', name: 'Torrentio', manifestUrl: 'https://t.test/manifest.json', base: 'https://t.test' }]),
    )
    api.kitsuIdFromMal.mockResolvedValue('244')
    api.getMalEpisodes.mockResolvedValue(page([ep(1)]))
    helper.addTorrent.mockResolvedValue(HASHES.right)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(streams))))
    return () => vi.unstubAllGlobals()
  })

  it('o episódio 1 não toca nem lista o da continuação, mesmo com mais seeds', async () => {
    api.getAniListEpisodeInfo.mockResolvedValue({ official: [], aired: [], related: ['BLEACH: Sennen Kessen-hen', 'BLEACH TYBW'] })
    render(<EpisodeList media={bleach()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 1' }))
    await screen.findByLabelText('Player')
    expect(helper.addTorrent).toHaveBeenCalledTimes(1)
    expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: expect.stringContaining(HASHES.right) })
    await userEvent.click(screen.getByRole('button', { name: 'Escolher outra versão' }))
    expect(within(screen.getByLabelText('Versões do episódio 1')).getAllByRole('listitem')).toHaveLength(1)
  })

  it('um extra do pacote não passa na frente do episódio, mas continua na lista', async () => {
    const extra = { title: 'Bleach 1080p\nSpecials/Bleach - 01.mkv\n👤 900 💾 1.04 GB\nDual Audio / 🇵🇹', infoHash: HASHES.sequel, fileIdx: 6 }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ streams: [extra, streams.streams[1]] }))))
    api.getAniListEpisodeInfo.mockResolvedValue({ official: [], aired: [], related: [] })
    render(<EpisodeList media={bleach()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 1' }))
    await screen.findByLabelText('Player')
    expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: expect.stringContaining(HASHES.right) })
    await userEvent.click(screen.getByRole('button', { name: 'Escolher outra versão' }))
    const items = within(screen.getByLabelText('Versões do episódio 1')).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[1]).toHaveTextContent('parece ser um extra')
  })

  it('clicar antes de o AniList responder espera os nomes da franquia', async () => {
    let extras!: (v: AniListEpisodeInfo) => void
    api.getAniListEpisodeInfo.mockReturnValue(new Promise((r) => (extras = r)))
    render(<EpisodeList media={bleach()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Assistir episódio 1' }))
    expect(helper.addTorrent).not.toHaveBeenCalled()
    extras({ official: [], aired: [], related: ['BLEACH: Sennen Kessen-hen'] })
    await screen.findByLabelText('Player')
    expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: expect.stringContaining(HASHES.right) })
  })
})

describe('continuar o anime', () => {
  beforeEach(() => {
    localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
    helper.loadFeedXml.mockResolvedValue(FEED)
    helper.addTorrent.mockResolvedValue(HASH)
  })

  it('o botão toca o episódio mesmo que a lista ainda não tenha chegado nele', async () => {
    recordWatched({ id: 1, title: 'Frieren', cover: '' }, '2', 'Sousou no Frieren — Ep 2')
    api.getMalEpisodes.mockResolvedValue(page([ep(1)], true))
    render(<EpisodeList media={titled()} />)
    const button = await screen.findByRole('button', { name: '▶ Continuar Ep 2' })
    await screen.findByText(/Feed Meu feed/)
    await userEvent.click(button)
    expect(await screen.findByText('Sousou no Frieren — Ep 2')).toBeInTheDocument()
  })

  it('terminado: oferece o seguinte; no último, nada', async () => {
    recordWatched({ id: 1, title: 'Frieren', cover: '' }, '1', 'k')
    saveResume('k', 1000, 1400)
    saveResume('k', 1390, 1400)
    api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2)]))
    const { unmount } = render(<EpisodeList media={{ ...titled(), episodes: 2 }} />)
    expect(await screen.findByRole('button', { name: '▶ Assistir Ep 2' })).toBeInTheDocument()
    expect(screen.getByText('Episódio 1').closest('li')).toHaveAttribute('aria-current', 'true')
    unmount()
    render(<EpisodeList media={{ ...titled(), episodes: 1 }} />)
    await screen.findByText('Episódio 1')
    expect(screen.queryByRole('button', { name: /^▶ (Continuar|Assistir) Ep/ })).toBeNull()
  })

  it('vindo de "Continuar assistindo", a página desce até o botão', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2)]))
    render(<EpisodeList media={titled()} startAt="2" />)
    expect(await screen.findByRole('button', { name: '▶ Continuar Ep 2' })).toBeInTheDocument()
    // o efeito roda logo depois de o botão aparecer
    await waitFor(() => expect(scroll).toHaveBeenCalled())
  })
})

it('os episódios aparecem sem esperar os extras do AniList, que entram depois', async () => {
  let extras!: (v: AniListEpisodeInfo) => void
  api.getAniListEpisodeInfo.mockReturnValue(new Promise((r) => (extras = r)))
  api.getMalEpisodes.mockResolvedValue(page([ep(1)]))
  render(<EpisodeList media={media()} />)
  expect(await screen.findByText('Episódio 1')).toBeInTheDocument()
  extras({ official: [{ title: 'Episode 1 - x', url: 'https://www.crunchyroll.com/1', site: 'Crunchyroll', thumbnail: null }], aired: [] })
  expect(await screen.findByRole('link', { name: /Crunchyroll/ })).toBeInTheDocument()
})

it('o +1 na lista depois do último episódio: a página oferece o mesmo que o cartão', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
  helper.loadFeedXml.mockResolvedValue(FEED)
  api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2)]))
  recordWatched({ id: 1, title: 'Frieren', cover: '' }, '1', 'k', localStorage, 1000)
  const now = Date.now()
  saveList(localStorage, {
    1: { id: 1, title: 'Frieren', cover: '', status: 'WATCHING', progress: 1, score: null, totalEpisodes: 28, updatedAt: now },
  })
  expect(continueItems(loadWatched(), loadList(localStorage), () => undefined)[0].to).toBe('/anime/1?ep=2')
  render(<EpisodeList media={titled()} startAt="2" />)
  expect(await screen.findByRole('button', { name: '▶ Assistir Ep 2' })).toBeInTheDocument()
  expect((await screen.findByText('Episódio 2')).closest('li')).toHaveAttribute('aria-current', 'true')
})

describe('marcas de visto', () => {
  const inList = (progress: number, updatedAt = Date.now() + 1000) =>
    saveList(localStorage, {
      1: { id: 1, title: 'Frieren', cover: '', status: 'WATCHING', progress, score: null, totalEpisodes: 28, updatedAt },
    })
  const row = async (n: number) => (await screen.findByText(`Episódio ${n}`)).closest('li')!

  it('episódios até o progresso da lista aparecem como vistos', async () => {
    api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2), ep(3)]))
    inList(2)
    render(<EpisodeList media={titled()} />)
    expect(await row(2)).toHaveTextContent('✓ Visto')
    expect(await row(3)).not.toHaveTextContent('✓ Visto')
    expect(screen.getAllByText('✓ Visto')).toHaveLength(2)
  })

  it('fora da lista: o terminado aparece como visto e o parado no meio diz onde parou', async () => {
    api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2), ep(3)]))
    const name = titled().title!.romaji
    saveResume(`${name} — Ep 1`, 1430, 1440)
    saveResume(`${name} — Ep 2`, 720, 1440)
    render(<EpisodeList media={titled()} />)
    expect(await row(1)).toHaveTextContent('✓ Visto')
    expect(await row(2)).toHaveTextContent('Parou em 12:00')
    expect((await row(3)).querySelector('.episode-seen, .episode-progress')).toBeNull()
  })

  it('viu o último que saiu: não oferece o que ainda não estreou', async () => {
    localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
    helper.loadFeedXml.mockResolvedValue(FEED)
    api.getMalEpisodes.mockResolvedValue(page([ep(1), ep(2)]))
    recordWatched({ id: 1, title: 'Frieren', cover: '' }, '1', 'k', localStorage, 1000)
    inList(1)
    const next = { episode: 2, airingAt: Math.floor(Date.now() / 1000) + 86400, timeUntilAiring: 86400 }
    render(<EpisodeList media={{ ...titled(), nextAiringEpisode: next }} startAt="2" />)
    expect(await screen.findByText(/encontrado/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ep 2$/ })).toBeNull()
  })
})

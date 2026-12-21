import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import Torrents, { timeAgo } from './Torrents'

const helper = vi.hoisted(() => ({
  helperOnline: vi.fn<() => Promise<boolean>>(),
  fetchFeedText: vi.fn<(url: string) => Promise<string>>(),
  addTorrent: vi.fn<(input: unknown) => Promise<string>>(),
  removeTorrent: vi.fn<(hash: string) => Promise<void>>(),
}))

vi.mock('../lib/helper', () => ({
  ...helper,
  torrentInfo: () => new Promise(() => {}),
  streamUrl: (hash: string, index: number) => `http://helper/stream/${hash}/${index}`,
}))

const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10'
const MAGNET = `magnet:?xt=urn:btih:${HASH}&dn=Sintel`
const XML = `<rss version="2.0"><channel><title>Filmes livres</title>
  <item><title>Sintel 1080p</title><link>${MAGNET.replace('&', '&amp;')}</link></item>
  <item><title>Big Buck Bunny</title>
    <enclosure url="https://example.com/bbb.torrent" length="734003200" type="application/x-bittorrent"/></item>
</channel></rss>`

const field = () => screen.getByLabelText('Endereço do feed, link magnet ou XML colado')

async function readText(text: string) {
  const user = userEvent.setup()
  await user.click(field())
  await user.paste(text)
  await user.click(screen.getByRole('button', { name: 'Ler' }))
  return user
}

beforeEach(() => {
  HTMLMediaElement.prototype.load = vi.fn()
  HTMLMediaElement.prototype.pause = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  localStorage.clear()
  for (const fn of Object.values(helper)) fn.mockReset()
  helper.helperOnline.mockResolvedValue(true)
  helper.removeTorrent.mockResolvedValue()
})

it('lê XML colado, lista os itens e filtra', async () => {
  render(<Torrents />)
  const user = await readText(XML)
  expect(await screen.findByText('Sintel 1080p')).toBeInTheDocument()
  expect(screen.getByText('Big Buck Bunny')).toBeInTheDocument()
  expect(screen.getByText(/700 MB/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Copiar magnet' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Copiar link do .torrent' })).toBeInTheDocument()
  await user.type(screen.getByLabelText('Filtrar pelo título'), 'bunny')
  expect(screen.queryByText('Sintel 1080p')).toBeNull()
  expect(screen.getByText('Big Buck Bunny')).toBeInTheDocument()
})

it('avisa quando o texto não é um feed', async () => {
  render(<Torrents />)
  await readText('<html><body>oi</body></html>')
  expect(await screen.findByRole('alert')).toHaveTextContent('Isso não parece um feed XML.')
})

it('▶ Assistir manda o magnet ao ajudante e abre o player; Parar remove', async () => {
  helper.addTorrent.mockResolvedValue(HASH)
  render(<Torrents />)
  const user = await readText(XML)
  await user.click((await screen.findAllByRole('button', { name: '▶ Assistir' }))[0])
  expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: MAGNET })
  expect(await screen.findByText('Procurando peers…')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Parar' }))
  expect(helper.removeTorrent).toHaveBeenCalledWith(HASH)
  expect(screen.queryByText('Procurando peers…')).toBeNull()
})

it('item só com link de .torrent manda o endereço', async () => {
  helper.addTorrent.mockResolvedValue(HASH)
  render(<Torrents />)
  const user = await readText(XML)
  await user.click((await screen.findAllByRole('button', { name: '▶ Assistir' }))[1])
  expect(helper.addTorrent).toHaveBeenCalledWith({ url: 'https://example.com/bbb.torrent' })
})

it('magnet colado vai direto para o player', async () => {
  helper.addTorrent.mockResolvedValue(HASH)
  render(<Torrents />)
  await readText(MAGNET)
  await waitFor(() => expect(helper.addTorrent).toHaveBeenCalledWith({ magnet: MAGNET }))
  expect(await screen.findByRole('button', { name: 'Parar' })).toBeInTheDocument()
})

it('sair da página remove o torrent ativo', async () => {
  helper.addTorrent.mockResolvedValue(HASH)
  const { unmount } = render(<Torrents />)
  await readText(MAGNET)
  await screen.findByRole('button', { name: 'Parar' })
  unmount()
  expect(helper.removeTorrent).toHaveBeenCalledWith(HASH)
})

it('com o ajudante desligado explica como ligar e oferece o cliente de torrent', async () => {
  helper.helperOnline.mockResolvedValue(false)
  render(<Torrents />)
  expect(await screen.findByText('Ajudante desligado')).toBeInTheDocument()
  expect(screen.getByText('npm run torrent')).toBeInTheDocument()
  await readText(XML)
  const links = await screen.findAllByRole('link', { name: 'Abrir no cliente de torrent' })
  expect(links[0]).toHaveAttribute('href', MAGNET)
  expect(links[1]).toHaveAttribute('href', 'https://example.com/bbb.torrent')
  expect(screen.queryByRole('button', { name: '▶ Assistir' })).toBeNull()
})

it('busca o feed pelo ajudante, salva e reabre', async () => {
  helper.fetchFeedText.mockResolvedValue(XML)
  render(<Torrents />)
  const user = await readText('https://example.com/rss')
  expect(helper.fetchFeedText).toHaveBeenCalledWith('https://example.com/rss')
  await user.click(await screen.findByRole('button', { name: '+ Salvar feed' }))
  expect(screen.queryByRole('button', { name: '+ Salvar feed' })).toBeNull()
  const chip = screen.getByRole('button', { name: 'Filmes livres' })
  await user.click(chip)
  expect(helper.fetchFeedText).toHaveBeenCalledTimes(2)
  await user.click(screen.getByRole('button', { name: 'Remover Filmes livres' }))
  expect(screen.queryByRole('button', { name: 'Filmes livres' })).toBeNull()
})

it('ajudante desligado e site bloqueando: pede para colar o XML', async () => {
  helper.helperOnline.mockResolvedValue(false)
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  render(<Torrents />)
  await readText('https://example.com/rss')
  expect(await screen.findByRole('alert')).toHaveTextContent('Este site não deixa o app ler o feed.')
  vi.unstubAllGlobals()
})

it('recusa texto que não é endereço, magnet nem XML', async () => {
  render(<Torrents />)
  await readText('qualquer coisa')
  expect(await screen.findByRole('alert')).toHaveTextContent('Cole o endereço de um feed')
})

it('timeAgo', () => {
  const now = Date.parse('2026-12-21T12:00:00Z')
  expect(timeAgo('2026-12-21T11:59:40Z', now)).toBe('agora')
  expect(timeAgo('2026-12-21T11:30:00Z', now)).toBe('há 30 min')
  expect(timeAgo('2026-12-21T10:00:00Z', now)).toBe('há 2 h')
  expect(timeAgo('2026-12-18T12:00:00Z', now)).toBe('há 3 d')
})

it('abre sozinho o feed padrão, uma vez só', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://example.com/rss')
  helper.fetchFeedText.mockResolvedValue(XML)
  render(<Torrents />)
  expect(await screen.findByText('Sintel 1080p')).toBeInTheDocument()
  expect(helper.fetchFeedText).toHaveBeenCalledTimes(1)
  expect(helper.fetchFeedText).toHaveBeenCalledWith('https://example.com/rss')
  expect(screen.getByRole('button', { name: 'Não abrir mais sozinho' })).toBeInTheDocument()
})

it('marca e desmarca o feed padrão', async () => {
  helper.fetchFeedText.mockResolvedValue(XML)
  render(<Torrents />)
  const user = await readText('https://example.com/rss')
  await user.click(await screen.findByRole('button', { name: '★ Abrir sempre este feed' }))
  expect(localStorage.getItem('aniradar:feeds:default:v1')).toBe('https://example.com/rss')
  // marcar como padrão também salva o feed, com ★ no chip
  expect(screen.getByRole('button', { name: '★ Filmes livres' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Não abrir mais sozinho' }))
  expect(localStorage.getItem('aniradar:feeds:default:v1')).toBeNull()
  expect(screen.getByRole('button', { name: 'Filmes livres' })).toBeInTheDocument()
})

it('feed padrão que falha mostra o erro e não tenta de novo sozinho', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://example.com/rss')
  helper.fetchFeedText.mockRejectedValue(new Error('O endereço respondeu com erro 500.'))
  render(<Torrents />)
  expect(await screen.findByRole('alert')).toHaveTextContent('O endereço respondeu com erro 500.')
  await new Promise((r) => setTimeout(r, 50))
  expect(helper.fetchFeedText).toHaveBeenCalledTimes(1)
})

it('feed padrão com {q} abre sem termo de busca', async () => {
  localStorage.setItem('aniradar:feeds:default:v1', 'https://feeds.test/rss?q={q}')
  helper.fetchFeedText.mockResolvedValue(XML)
  render(<Torrents />)
  expect(await screen.findByText('Sintel 1080p')).toBeInTheDocument()
  expect(helper.fetchFeedText).toHaveBeenCalledWith('https://feeds.test/rss?q=')
  expect(screen.getByRole('button', { name: 'Não abrir mais sozinho' })).toBeInTheDocument()
})

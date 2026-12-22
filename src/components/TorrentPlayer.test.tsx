import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TorrentInfo } from '../lib/helper'
import TorrentPlayer from './TorrentPlayer'

// função simples em vez de vi.fn: o vitest falha o teste quando um mock devolve promessa rejeitada
let offline: false | 'down' | 'gone' = false
vi.mock('../lib/helper', () => ({
  torrentInfo: (hash: string) => (offline ? Promise.reject(offline === 'gone' ? { status: 404 } : new Error('offline')) : infoMock(hash)),
  streamUrl: (hash: string, index: number) => `http://helper/stream/${hash}/${index}`,
}))

const infoMock = vi.fn<(hash: string) => Promise<TorrentInfo>>()
const mockInfo = infoMock

const base: TorrentInfo = {
  infoHash: 'abc',
  name: 'Pacote',
  ready: true,
  progress: 0.1,
  numPeers: 4,
  downloadSpeed: 2 * 1024 * 1024,
  uploadSpeed: 0,
  files: [
    { index: 0, name: 'Pacote/leia.txt', length: 10, progress: 1, isVideo: false },
    { index: 1, name: 'Pacote/ep01.mp4', length: 100, progress: 0.42, isVideo: true },
    { index: 2, name: 'Pacote/ep02.mkv', length: 900, progress: 0.07, isVideo: true },
  ],
}

beforeEach(() => {
  // o jsdom não implementa mídia
  HTMLMediaElement.prototype.load = vi.fn()
  HTMLMediaElement.prototype.pause = vi.fn()
  offline = false
  mockInfo.mockReset()
})

it('mostra "Procurando peers…" enquanto não há metadados', async () => {
  mockInfo.mockResolvedValue({ ...base, ready: false, files: [] })
  render(<TorrentPlayer infoHash="abc" onStop={() => {}} />)
  expect(await screen.findByText('Procurando peers…')).toBeInTheDocument()
  expect(document.querySelector('video')).toBeNull()
})

it('avisa quando o torrent não tem vídeo', async () => {
  mockInfo.mockResolvedValue({ ...base, files: [base.files[0]] })
  render(<TorrentPlayer infoHash="abc" onStop={() => {}} />)
  expect(await screen.findByText('Este torrent não tem arquivo de vídeo.')).toBeInTheDocument()
})

it('num pacote, abre o episódio pedido e ainda deixa trocar de arquivo', async () => {
  mockInfo.mockResolvedValue(base)
  render(<TorrentPlayer infoHash="abc" pickFile={(v) => v[0]} onStop={() => {}} />)
  expect(await screen.findByTitle('Pacote/ep01.mp4')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText(/Arquivo/), '2')
  expect(await screen.findByTitle('Pacote/ep02.mkv')).toBeInTheDocument()
})

it('toca o maior vídeo, mostra o estado e deixa trocar de arquivo', async () => {
  mockInfo.mockResolvedValue(base)
  render(<TorrentPlayer infoHash="abc" onStop={() => {}} />)
  const video = await screen.findByTitle('Pacote/ep02.mkv')
  expect(video.getAttribute('src')).toMatch(/^http:\/\/helper\/stream\/abc\/2\?s=\w+$/)
  expect(screen.getByText(/7% · 4 peers · 2 MB\/s/)).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText(/Arquivo/), '1')
  expect(screen.getByTitle('Pacote/ep01.mp4').getAttribute('src')).toMatch(/\/stream\/abc\/1\?s=\w+$/)
  // o vídeo anterior foi descarregado ao sair da tela
  await waitFor(() => expect(HTMLMediaElement.prototype.load).toHaveBeenCalled())
  // o que está na tela continua com o endereço
  expect(screen.getByTitle('Pacote/ep01.mp4')).toHaveAttribute('src')
  expect(screen.getByText(/42% · 4 peers/)).toBeInTheDocument()
})

it('em StrictMode (desenvolvimento) o vídeo na tela mantém o endereço', async () => {
  mockInfo.mockResolvedValue(base)
  render(
    <StrictMode>
      <TorrentPlayer infoHash="abc" onStop={() => {}} />
    </StrictMode>,
  )
  const video = await screen.findByTitle('Pacote/ep02.mkv')
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(video.getAttribute('src')).toMatch(/\/stream\/abc\/2\?s=\w+$/)
})

it('avisa quando o navegador não consegue tocar e oferece o cliente de torrent', async () => {
  mockInfo.mockResolvedValue(base)
  render(<TorrentPlayer infoHash="abc" fallbackLink="magnet:?xt=urn:btih:abc" onStop={() => {}} />)
  fireEvent.error(await screen.findByTitle('Pacote/ep02.mkv'))
  expect(screen.getByRole('alert')).toHaveTextContent('O navegador não conseguiu tocar este arquivo')
  expect(screen.getByRole('link', { name: /Abrir no cliente de torrent/ })).toHaveAttribute(
    'href',
    'magnet:?xt=urn:btih:abc',
  )
})

it('avisa quando o ajudante para de responder', async () => {
  offline = 'down'
  render(<TorrentPlayer infoHash="abc" onStop={() => {}} />)
  expect(await screen.findByText('O ajudante parou de responder.', {}, { timeout: 4000 })).toBeInTheDocument()
})

it('avisa quando o torrent foi encerrado no ajudante (404)', async () => {
  offline = 'gone'
  render(<TorrentPlayer infoHash="abc" onStop={() => {}} />)
  expect(await screen.findByText(/Este torrent foi encerrado/)).toBeInTheDocument()
})

it('Parar chama onStop', async () => {
  mockInfo.mockResolvedValue(base)
  const onStop = vi.fn()
  render(<TorrentPlayer infoHash="abc" onStop={onStop} />)
  await userEvent.click(screen.getByRole('button', { name: 'Parar' }))
  expect(onStop).toHaveBeenCalledOnce()
})

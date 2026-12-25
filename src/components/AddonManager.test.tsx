import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../lib/helper', () => ({
  helperOnline: async () => false,
  fetchFeedText: async () => '',
}))

import AddonManager from './AddonManager'

const MANIFEST = {
  id: 'com.stremio.torrentio.addon',
  name: 'Torrentio',
  resources: ['stream'],
  types: ['series', 'anime'],
  idPrefixes: ['tt', 'kitsu'],
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

it('adiciona pelo manifest e remove', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(MANIFEST))))
  render(<AddonManager />)
  await userEvent.type(screen.getByLabelText('Endereço do manifest.json do add-on'), 'https://torrentio.strem.fun/manifest.json')
  await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
  expect(await screen.findByText('Torrentio adicionado.')).toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem('aniradar:addons:v1')!)).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Remover Torrentio' }))
  expect(JSON.parse(localStorage.getItem('aniradar:addons:v1')!)).toHaveLength(0)
})

it('mostra o motivo quando o add-on não serve', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ id: 'os', name: 'OpenSubtitles', resources: ['subtitles'], types: ['series'] }))),
  )
  render(<AddonManager />)
  await userEvent.type(screen.getByLabelText('Endereço do manifest.json do add-on'), 'https://os.test/manifest.json')
  await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
  expect(await screen.findByText(/OpenSubtitles não entrega vídeos/)).toBeInTheDocument()
})

it('adiciona o Anime Fire com um toque e ele sai da oferta', async () => {
  render(<AddonManager />)
  await userEvent.click(screen.getByRole('button', { name: 'Adicionar o Anime Fire' }))
  expect(screen.getByLabelText('Add-ons instalados')).toHaveTextContent('Anime Fire')
  expect(screen.queryByRole('button', { name: 'Adicionar o Anime Fire' })).not.toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem('aniradar:addons:v1')!)).toEqual([
    { id: 'vistream.animefire', name: 'Anime Fire', manifestUrl: 'vistream://animefire/manifest.json', base: 'vistream://animefire', idPrefixes: ['kitsu'] },
  ])
})

it('no celular as fontes também são oferecidas, e a que não vale na TV avisa', () => {
  window.aniradar = { desktop: true, platform: 'android' } as typeof window.aniradar
  render(<AddonManager />)
  expect(screen.getByRole('button', { name: 'Adicionar o Anime Fire' }).closest('p')).not.toHaveTextContent('Não vale na TV')
  expect(screen.getByRole('button', { name: 'Adicionar o DattebayoBR' }).closest('p')).toHaveTextContent('Não vale na TV')
  delete window.aniradar
})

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

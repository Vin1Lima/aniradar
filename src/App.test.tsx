import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearCache } from './api/anilist'
import App from './App'

beforeEach(() => {
  localStorage.clear()
  clearCache()
  window.location.hash = '#/'
})
afterEach(() => vi.unstubAllGlobals())

it('sem internet mostra a mensagem e o botão de tentar de novo', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  render(<App />)
  expect(await screen.findByText('Sem conexão com a internet.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
})

it('erro inesperado numa tela não deixa o app em branco', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ data: { Page: { media: [{ id: 1 }] } } }), { status: 200 }),
  ))
  render(<App />)
  expect(await screen.findByText(/Algo quebrou nesta tela/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Recarregar' })).toBeInTheDocument()
  expect(screen.getByText('Radar')).toBeInTheDocument()
})

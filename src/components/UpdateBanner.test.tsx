import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { DesktopBridge } from '../lib/desktop'
import type { UpdateState } from '../lib/updateState'
import UpdatePrompt, { UpdateStatus } from './UpdateBanner'

function bridge(initial: UpdateState) {
  let listener: ((s: UpdateState) => void) | null = null
  const updates = {
    state: vi.fn(async () => initial),
    check: vi.fn(async () => initial),
    download: vi.fn(async () => true),
    install: vi.fn(async () => true),
    onState: vi.fn((cb: (s: UpdateState) => void) => {
      listener = cb
      return () => (listener = null)
    }),
  }
  window.aniradar = { desktop: true, updates } as unknown as DesktopBridge
  return { updates, push: (s: UpdateState) => act(() => listener?.(s)) }
}

afterEach(() => {
  delete window.aniradar
})

it('versão nova: pergunta se quer atualizar e, aceitando, baixa e mostra o andamento', async () => {
  const { updates, push } = bridge({ status: 'available', current: '0.3.0', version: '0.4.0' })
  render(<UpdatePrompt />)
  expect(await screen.findByText('ViStream 0.4.0 disponível')).toBeInTheDocument()
  expect(screen.getByText(/Você está na versão 0.3.0/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }))
  expect(updates.download).toHaveBeenCalled()
  push({ status: 'downloading', current: '0.3.0', version: '0.4.0', percent: 42 })
  expect(screen.getByText('Baixando o ViStream 0.4.0…')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42')
  push({ status: 'ready', current: '0.3.0', version: '0.4.0', percent: 100 })
  expect(screen.getByText('Instalando o ViStream 0.4.0…')).toBeInTheDocument()
})

it('"Agora não" esconde o aviso', async () => {
  bridge({ status: 'available', current: '0.3.0', version: '0.4.0' })
  render(<UpdatePrompt />)
  await userEvent.click(await screen.findByRole('button', { name: 'Agora não' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('na versão mais recente ou no site, não mostra nada', async () => {
  bridge({ status: 'latest', current: '0.4.0' })
  const { container } = render(<UpdatePrompt />)
  await act(async () => {})
  expect(container).toBeEmptyDOMElement()
  delete window.aniradar
  const site = render(<UpdatePrompt />)
  expect(site.container).toBeEmptyDOMElement()
})

it('download interrompido oferece tentar de novo', async () => {
  bridge({ status: 'error', current: '0.3.0', version: '0.4.0', percent: 10, error: 'net' })
  render(<UpdatePrompt />)
  expect(await screen.findByText(/O download parou/)).toBeInTheDocument()
})

it('instalador que não abriu: diz o que houve e oferece tentar de novo, em vez de ficar em "Instalando…"', async () => {
  const { updates, push } = bridge({ status: 'ready', current: '0.3.0', version: '0.4.0', percent: 100 })
  render(<UpdatePrompt />)
  expect(await screen.findByText('Instalando o ViStream 0.4.0…')).toBeInTheDocument()
  push({ status: 'error', current: '0.3.0', version: '0.4.0', percent: 100, error: 'O instalador da versão nova não abriu.' })
  expect(screen.queryByText(/Instalando/)).toBeNull()
  expect(screen.getByText(/foi baixada, mas a instalação não começou/)).toBeInTheDocument()
  expect(screen.queryByText(/O download parou/)).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }))
  expect(updates.download).toHaveBeenCalled()
})

it('enquanto baixa, avisa que com um vídeo aberto o app só reinicia depois de o player fechar', async () => {
  bridge({ status: 'downloading', current: '0.3.0', version: '0.4.0', percent: 42 })
  render(<UpdatePrompt />)
  expect(await screen.findByText(/42%\. Quando terminar, o app reinicia sozinho na versão nova\. Com um vídeo aberto, ele espera você fechar o player\./)).toBeInTheDocument()
})

it('Minha conta mostra a versão e o botão de atualizar', async () => {
  const { updates } = bridge({ status: 'available', current: '0.3.0', version: '0.4.0' })
  render(<UpdateStatus />)
  await userEvent.click(await screen.findByRole('button', { name: 'Atualizar para a 0.4.0' }))
  expect(updates.download).toHaveBeenCalled()
})

it('no celular, avisa que o Android pede para confirmar e deixa abrir o instalador de novo', async () => {
  const { updates, push } = bridge({ status: 'available', current: '0.5.0', version: '0.6.0' })
  window.aniradar!.platform = 'android'
  render(<UpdatePrompt />)
  expect(await screen.findByText(/o Android pede para confirmar a instalação/)).toBeInTheDocument()
  push({ status: 'downloading', current: '0.5.0', version: '0.6.0', percent: 30 })
  expect(screen.getByText(/30%\. Quando terminar, o Android pede para confirmar a instalação/)).toBeInTheDocument()
  expect(screen.queryByText(/vídeo aberto/)).toBeNull()
  push({ status: 'ready', current: '0.5.0', version: '0.6.0', percent: 100 })
  expect(screen.getByText('ViStream 0.6.0 pronto para instalar')).toBeInTheDocument()
  expect(screen.queryByText(/reinicia sozinho|abre de novo/)).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Instalar' }))
  expect(updates.install).toHaveBeenCalled()
})

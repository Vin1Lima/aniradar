import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PARTY_OFF } from '../lib/party'
import type { PartyState } from '../lib/party'
import PartyMenu from './PartyMenu'

const on: PartyState = { status: 'on', address: 'a-b.trycloudflare.com', viewers: 0, video: 'preparing' }

function setup(state: PartyState) {
  const onAction = vi.fn()
  render(<PartyMenu state={state} onAction={onAction} />)
  return onAction
}

it('desligada: explica e abre a sala', async () => {
  const onAction = setup(PARTY_OFF)
  await userEvent.click(screen.getByRole('button', { name: 'Abrir a sala' }))
  expect(onAction).toHaveBeenCalledWith('start')
})

it('abrindo: dá para desistir', async () => {
  const onAction = setup({ ...PARTY_OFF, status: 'starting' })
  expect(screen.getByRole('status')).toHaveTextContent('Abrindo a sala…')
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(onAction).toHaveBeenCalledWith('stop')
})

it('aberta: mostra o endereço, copia, diz quem está vendo e encerra', async () => {
  const onAction = setup({ ...on, viewers: 2, video: 'ready' })
  expect(screen.getByText('a-b.trycloudflare.com')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('2 pessoas na sala')
  await userEvent.click(screen.getByRole('button', { name: 'Copiar o endereço' }))
  expect(onAction).toHaveBeenCalledWith('copy')
  expect(screen.getByRole('button', { name: 'Endereço copiado' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Encerrar a sala' }))
  expect(onAction).toHaveBeenLastCalledWith('stop')
})

it('avisa quando o vídeo não acompanha ou não converte', () => {
  setup({ ...on, video: 'slow' })
  expect(screen.getByRole('status')).toHaveTextContent('Pause um pouco')
})

it('deu errado: diz por quê e deixa tentar de novo', async () => {
  const onAction = setup({ ...PARTY_OFF, status: 'error', message: 'Falta o programa cloudflared.' })
  expect(screen.getByRole('alert')).toHaveTextContent('Falta o programa cloudflared.')
  await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(onAction).toHaveBeenCalledWith('start')
})

it('endereço fixo: não pede para colar nada; se não deu para anotar, mostra o jeito manual', () => {
  const { unmount } = render(<PartyMenu state={{ ...on, fixed: true }} onAction={vi.fn()} />)
  expect(screen.queryByRole('button', { name: 'Copiar o endereço' })).toBeNull()
  expect(screen.getByText(/comece a atividade/i)).toBeInTheDocument()
  unmount()
  setup({ ...on, fixed: false })
  expect(screen.getByText(/Não consegui avisar a atividade/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Copiar o endereço' })).toBeInTheDocument()
})

it('diz que ninguém assiste sem a permissão', () => {
  setup({ ...on, fixed: true })
  expect(screen.getByText(/só assiste quem você deixar/i)).toBeInTheDocument()
})

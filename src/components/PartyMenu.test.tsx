import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { PARTY_OFF } from '../lib/party'
import type { PartyState } from '../lib/party'
import { PREFS_KEY } from '../lib/prefs'
import PartyMenu from './PartyMenu'

const on: PartyState = { status: 'on', address: 'a-b.trycloudflare.com', viewers: 0, video: 'preparing' }

beforeEach(() => localStorage.setItem(PREFS_KEY, JSON.stringify({ discord: true, discordApp: '123456789012345678' })))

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

it('aberta: diz quem está vendo e encerra', async () => {
  const onAction = setup({ ...on, viewers: 2, video: 'ready', fixed: true })
  expect(screen.getByRole('status')).toHaveTextContent('2 pessoas na sala')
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

it('nunca manda mexer no portal nem colar endereço', () => {
  for (const fixed of [undefined, true, false]) {
    const { container, unmount } = render(<PartyMenu state={{ ...on, fixed }} onAction={vi.fn()} />)
    expect(container).not.toHaveTextContent(/portal|cole|endereço|trycloudflare/i)
    expect(screen.queryByRole('link')).toBeNull()
    unmount()
  }
})

it('só manda começar a atividade quando ela já sabe achar a sala', () => {
  const { rerender } = render(<PartyMenu state={on} onAction={vi.fn()} />)
  expect(screen.getByText(/Avisando a atividade/)).toBeInTheDocument()
  expect(screen.queryByText(/comece a atividade/i)).toBeNull()
  rerender(<PartyMenu state={{ ...on, fixed: true }} onAction={vi.fn()} />)
  expect(screen.getByText(/comece a atividade/i)).toBeInTheDocument()
  rerender(<PartyMenu state={{ ...on, fixed: false }} onAction={vi.fn()} />)
  expect(screen.getByRole('alert')).toHaveTextContent('não consegui avisar a atividade')
})

it('sem o Application ID, a sala abre só com o link e a atividade é um extra', () => {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ discord: true }))
  setup({ ...on, link: 'https://a-b.trycloudflare.com/#chave' })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByText(/Avisando a atividade/)).toBeNull()
  expect(screen.getByText(/Application ID em Minha conta/)).toBeInTheDocument()
})

it('pela atividade, diz que ninguém assiste sem a permissão', () => {
  setup({ ...on, fixed: true })
  expect(screen.getByText(/só entra quem você deixar/i)).toBeInTheDocument()
})

it('aberta: copia o link dos convidados e avisa que copiou', async () => {
  const onAction = setup({ ...on, link: 'https://a-b.trycloudflare.com/#chave' })
  await userEvent.click(screen.getByRole('button', { name: 'Copiar link' }))
  expect(onAction).toHaveBeenLastCalledWith('copy')
  expect(screen.getByRole('button', { name: 'Link copiado' })).toBeInTheDocument()
  expect(screen.getByText(/quem tem o link entra direto/i)).toBeInTheDocument()
})

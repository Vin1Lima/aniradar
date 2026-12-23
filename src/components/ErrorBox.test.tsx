import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { AniListError } from '../api/anilist'
import { NotFoundError } from '../api/errors'
import ErrorBox from './ErrorBox'

it('mostra a mensagem de limite e chama onRetry', async () => {
  const onRetry = vi.fn()
  render(<ErrorBox error={new AniListError('x', 'rate-limit')} onRetry={onRetry} />)
  expect(screen.getByText(/Muitas consultas ao AniList/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(onRetry).toHaveBeenCalledOnce()
})

it('sem conexão', () => {
  render(<ErrorBox error={new AniListError('x', 'network')} onRetry={() => {}} />)
  expect(screen.getByText('Sem conexão com a internet.')).toBeInTheDocument()
})

it('erro genérico', () => {
  render(<ErrorBox error={new Error('boom')} onRetry={() => {}} />)
  expect(screen.getByText('Algo deu errado ao carregar.')).toBeInTheDocument()
})

it('o que não existe não oferece tentar de novo, e sim voltar ao início', () => {
  render(<ErrorBox error={new NotFoundError('Anime não encontrado.')} onRetry={() => {}} />)
  expect(screen.getByText('Anime não encontrado.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '#/')
})

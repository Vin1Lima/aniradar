import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import LegalPage from './Legal'

it('a política diz que a conta guarda as preferências (ex.: preferir dublado)', () => {
  render(
    <MemoryRouter>
      <LegalPage doc="privacidade" />
    </MemoryRouter>,
  )
  expect(screen.getByText(/as suas preferências \(como preferir dublado\)/)).toBeInTheDocument()
  expect(screen.getByText(/os últimos episódios que você assistiu/)).toBeInTheDocument()
})

it('a política conta o que a sala do Discord guarda e por onde o vídeo passa', () => {
  render(
    <MemoryRouter>
      <LegalPage doc="privacidade" />
    </MemoryRouter>,
  )
  expect(screen.getByText(/a conta guarda também o endereço dela e a hora/)).toBeInTheDocument()
  expect(screen.getByText(/pela Cloudflare e pelo Discord/)).toBeInTheDocument()
})

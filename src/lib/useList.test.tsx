import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useList } from './useList'

function Count() {
  const { list } = useList()
  return <p>{Object.keys(list).length} itens</p>
}

afterEach(() => vi.restoreAllMocks())

it('armazenamento bloqueado não derruba a tela', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError')
  })
  render(<Count />)
  expect(screen.getByText('0 itens')).toBeInTheDocument()
})

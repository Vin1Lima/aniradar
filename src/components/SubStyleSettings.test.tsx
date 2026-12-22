import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { PREFS_KEY } from '../lib/prefs'
import SubStyleSettings from './SubStyleSettings'

afterEach(() => localStorage.clear())
const stored = () => JSON.parse(localStorage.getItem(PREFS_KEY)!)

it('muda o tamanho sem apagar o dublado, e volta ao normal', async () => {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ptDub: true }))
  render(<SubStyleSettings />)
  expect(screen.getByRole('group', { name: 'Legenda' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Muito grande' }))
  expect(stored()).toEqual({ ptDub: true, sub: { size: 'huge' } })
  expect(screen.getByRole('button', { name: 'Muito grande' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Normal' }))
  expect(stored()).toEqual({ ptDub: true })
})

it('a amostra acompanha a escolha', async () => {
  const { container } = render(<SubStyleSettings />)
  await userEvent.click(screen.getByRole('button', { name: 'Amarela' }))
  await userEvent.click(screen.getByRole('button', { name: 'Preto' }))
  expect(container.querySelector('.sub-sample span')).toHaveStyle({ color: '#ffe94a', backgroundColor: 'rgb(0, 0, 0)' })
})

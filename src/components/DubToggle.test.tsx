import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import DubToggle from './DubToggle'

afterEach(() => localStorage.clear())

it('começa desligada e, ao marcar, guarda a preferência', async () => {
  render(<DubToggle />)
  const box = screen.getByRole('checkbox', { name: 'Preferir dublado em português' })
  expect(box).not.toBeChecked()
  await userEvent.click(box)
  expect(box).toBeChecked()
  expect(JSON.parse(localStorage.getItem('aniradar:prefs:v1')!)).toEqual({ ptDub: true })
  await userEvent.click(box)
  expect(JSON.parse(localStorage.getItem('aniradar:prefs:v1')!)).toEqual({ ptDub: false })
})

it('já ligada (ex.: veio da conta), começa marcada', () => {
  localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ ptDub: true }))
  render(<DubToggle />)
  expect(screen.getByRole('checkbox', { name: 'Preferir dublado em português' })).toBeChecked()
})

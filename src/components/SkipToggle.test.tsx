import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { PREFS_KEY } from '../lib/prefs'
import SkipToggle from './SkipToggle'

afterEach(() => localStorage.clear())

it('liga e desliga sem apagar o resto', async () => {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ptDub: true }))
  render(<SkipToggle />)
  const box = screen.getByRole('checkbox', { name: 'Pular aberturas sozinho' })
  expect(box).not.toBeChecked()
  await userEvent.click(box)
  expect(box).toBeChecked()
  expect(JSON.parse(localStorage.getItem(PREFS_KEY)!)).toEqual({ ptDub: true, skipAuto: true })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import type { DesktopBridge } from '../lib/desktop'
import { PREFS_KEY, readPrefs } from '../lib/prefs'
import PartyToggle from './PartyToggle'

afterEach(() => {
  localStorage.clear()
  delete window.aniradar
})

it('só aparece no app do PC, desligada, e guarda sem apagar o resto', async () => {
  const { unmount } = render(<PartyToggle />)
  expect(screen.queryByRole('checkbox')).toBeNull()
  unmount()

  localStorage.setItem(PREFS_KEY, JSON.stringify({ ptDub: true }))
  window.aniradar = { desktop: true, party: {} } as DesktopBridge
  render(<PartyToggle />)
  const box = screen.getByRole('checkbox', { name: 'Assistir no Discord (em teste)' })
  expect(box).not.toBeChecked()
  await userEvent.click(box)
  expect(box).toBeChecked()
  expect(readPrefs(localStorage)).toEqual({ ptDub: true, discord: true })
})

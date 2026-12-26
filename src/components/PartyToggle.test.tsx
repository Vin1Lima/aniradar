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
  const box = screen.getByRole('checkbox', { name: 'Assistir com amigos (em teste)' })
  expect(box).not.toBeChecked()
  await userEvent.click(box)
  expect(box).toBeChecked()
  expect(readPrefs(localStorage)).toEqual({ ptDub: true, discord: true })
})

it('guarda o código do aplicativo só quando ele é válido, e mostra as três linhas do portal', async () => {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ discord: true }))
  window.aniradar = { desktop: true, party: {} } as DesktopBridge
  render(<PartyToggle />)
  const field = screen.getByRole('textbox', { name: 'Application ID do seu aplicativo no Discord' })
  await userEvent.type(field, '1234')
  expect(readPrefs(localStorage).discordApp).toBeUndefined()
  await userEvent.clear(field)
  await userEvent.type(field, '123456789012345678')
  expect(readPrefs(localStorage)).toEqual({ discord: true, discordApp: '123456789012345678' })
  expect(screen.getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual([
    expect.stringMatching(/^\/conta/),
    '/sala/{subdomain}{subdomain}.trycloudflare.com',
    '/vin1lima.github.io/aniradar/discord',
  ])
})

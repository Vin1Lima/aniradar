import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import ExtensionSources from './ExtensionSources'

const FIRE = { pkg: 'a.pt.fire', nome: 'Anime Fire', versao: '16.12', adulto: false, instalada: false, atualizar: false }
const ITO = { pkg: 'a.pt.ito', nome: 'AnimeIto', versao: '16.21', adulto: false, instalada: false, atualizar: false }
const ADULT = { pkg: 'a.pt.adulta', nome: 'Fonte Adulta', versao: '16.4', adulto: true, instalada: false, atualizar: false }

type Row = typeof FIRE & { erro?: string }

/** Ajudante de mentira: guarda o que está instalado, como o de verdade. */
function helper(rows: Row[], opts: { missing?: boolean; fail?: string } = {}) {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).split('/ext/fontes')[1]
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    if (opts.missing) return new Response(JSON.stringify({ instalado: false, fontes: [] }))
    if (method === 'GET') return new Response(JSON.stringify({ instalado: true, fontes: rows }))
    if (opts.fail) return new Response(JSON.stringify({ error: opts.fail }), { status: 502 })
    rows = rows.map((r) => (path === `/${r.pkg}` ? { ...r, instalada: method === 'POST', atualizar: false } : r))
    return new Response(JSON.stringify({ instalado: true }))
  }))
  return calls
}

const android = () => {
  window.aniradar = { desktop: true, platform: 'android', helperUrl: 'http://127.0.0.1:1/k' } as never
}
const row = (name: string) => within(screen.getByText(name).closest('li')!)

afterEach(() => {
  vi.unstubAllGlobals()
  delete window.aniradar
})

it('instala e remove uma fonte', async () => {
  android()
  const calls = helper([FIRE, ITO])
  render(<ExtensionSources />)
  await userEvent.click(await screen.findByRole('button', { name: 'Instalar AnimeIto' }))
  expect(await screen.findByRole('button', { name: 'Remover AnimeIto' })).toBeInTheDocument()
  // a linha não muda de lugar debaixo do dedo
  expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('AnimeIto')
  await userEvent.click(screen.getByRole('button', { name: 'Remover AnimeIto' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Instalar Anime Fire' }))
  expect(await screen.findByRole('button', { name: 'Remover Anime Fire' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Anime Fire instalada.')
  expect(row('AnimeIto').getByRole('button', { name: 'Instalar AnimeIto' })).toBeEnabled()
  await userEvent.click(screen.getByRole('button', { name: 'Remover Anime Fire' }))
  expect(await screen.findByRole('button', { name: 'Instalar Anime Fire' })).toBeInTheDocument()
  expect(calls).toContain('POST /a.pt.fire')
  expect(calls).toContain('DELETE /a.pt.fire')
})

it('remove mesmo sem internet para buscar a lista de novo', async () => {
  android()
  helper([{ ...FIRE, instalada: true }])
  render(<ExtensionSources />)
  const remove = await screen.findByRole('button', { name: 'Remover Anime Fire' })
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'DELETE' ? new Response('{"instalado":true}') : new Response('{"error":"confira a internet"}', { status: 502 }),
  ))
  await userEvent.click(remove)
  expect(await screen.findByRole('button', { name: 'Instalar Anime Fire' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('esconde as +18 até a pessoa pedir, mas mostra a que já está instalada', async () => {
  android()
  helper([FIRE, ADULT, { ...ADULT, pkg: 'a.pt.outra', nome: 'Adulta Instalada', instalada: true }])
  render(<ExtensionSources />)
  expect(await screen.findByText('Adulta Instalada')).toBeInTheDocument()
  expect(screen.queryByText('Fonte Adulta')).toBeNull()
  await userEvent.click(screen.getByRole('checkbox', { name: /\+18/ }))
  expect(row('Fonte Adulta').getByText(/\+18/)).toBeInTheDocument()
})

it('oferece a atualização e avisa a que não abriu', async () => {
  android()
  const calls = helper([{ ...FIRE, instalada: true, atualizar: true }, { ...ITO, instalada: true, erro: 'arquivo estragado' }])
  render(<ExtensionSources />)
  await userEvent.click(await screen.findByRole('button', { name: 'Atualizar Anime Fire' }))
  expect(calls).toContain('POST /a.pt.fire')
  expect(row('AnimeIto').getByText(/não abriu/)).toBeInTheDocument()
})

it('mostra o motivo quando a instalação falha', async () => {
  android()
  helper([FIRE], { fail: 'a assinatura não é a do repositório' })
  render(<ExtensionSources />)
  await userEvent.click(await screen.findByRole('button', { name: 'Instalar Anime Fire' }))
  await screen.findByRole('alert')
  // na própria linha: no alto da lista ficaria fora da vista
  expect(row('Anime Fire').getByRole('alert')).toHaveTextContent('a assinatura não é a do repositório')
  expect(screen.getByRole('button', { name: 'Instalar Anime Fire' })).toBeEnabled()
})

it('sem a lista, deixa tentar de novo', async () => {
  android()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'confira a internet' }), { status: 502 })))
  render(<ExtensionSources />)
  expect(await screen.findByRole('alert')).toHaveTextContent('confira a internet')
  helper([FIRE])
  await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByText('Anime Fire')).toBeInTheDocument()
})

it('não aparece sem o app ajudante nem fora do Android', async () => {
  const calls = helper([], { missing: true })
  const { container, rerender } = render(<ExtensionSources />)
  expect(calls).toEqual([])
  android()
  rerender(<ExtensionSources key="android" />)
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  expect(container).toBeEmptyDOMElement()
})

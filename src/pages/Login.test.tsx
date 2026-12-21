import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearCache } from '../api/anilist'
import App from '../App'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { fakeSupabase } from '../test/fakeSupabase'

beforeEach(() => {
  localStorage.clear()
  clearCache()
  window.location.hash = '#/lista'
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
})
afterEach(() => vi.unstubAllGlobals())

it('sem conta mostra a tela de entrar; entrar abre o app com o nome da conta', async () => {
  const { client, auth } = fakeSupabase()
  render(<App client={client} />)
  const form = await screen.findByRole('form', { name: 'Entrar' })
  expect(form).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('E-mail'), 'vini@exemplo.com')
  await userEvent.type(screen.getByLabelText('Senha'), 'errada')
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.')

  await userEvent.clear(screen.getByLabelText('Senha'))
  await userEvent.type(screen.getByLabelText('Senha'), 'segredo123')
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  expect(auth.signInWithPassword).toHaveBeenLastCalledWith({ email: 'vini@exemplo.com', password: 'segredo123' })
  expect(await screen.findByText('Vini')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
})

it('criar conta manda o nome; sair volta para a tela de entrar', async () => {
  const { client, auth } = fakeSupabase()
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('tab', { name: 'Criar conta' }))
  await userEvent.type(screen.getByLabelText('Nome'), 'Ana')
  await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com')
  await userEvent.type(screen.getByLabelText('Senha'), 'abc')
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  // o navegador barra pelo minLength; o app também confere
  expect(auth.signUp).not.toHaveBeenCalled()
  await userEvent.type(screen.getByLabelText('Senha'), 'defgh')
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(auth.signUp).toHaveBeenCalledWith({
    email: 'ana@exemplo.com',
    password: 'abcdefgh',
    options: { data: { name: 'Ana' } },
  })
  expect(await screen.findByText('Ana')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
})

it('com confirmação de e-mail ligada, avisa para confirmar', async () => {
  const { client } = fakeSupabase({ confirm: true })
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('tab', { name: 'Criar conta' }))
  await userEvent.type(screen.getByLabelText('Nome'), 'Ana')
  await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com')
  await userEvent.type(screen.getByLabelText('Senha'), 'abcdefgh')
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Confira seu e-mail para ativar a conta e depois entre.')
})

it('esqueci a senha manda o link para o e-mail', async () => {
  const { client, auth } = fakeSupabase()
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Esqueci a senha' }))
  await userEvent.type(screen.getByLabelText('E-mail'), 'vini@exemplo.com')
  await userEvent.click(screen.getByRole('button', { name: 'Enviar o link' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Enviamos um link para vini@exemplo.com.')
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('vini@exemplo.com', expect.objectContaining({ redirectTo: expect.any(String) }))
})

it('o link do e-mail abre a página de senha nova', async () => {
  window.location.hash = '#access_token=AT&refresh_token=RT&type=recovery&expires_in=3600'
  const { client, auth } = fakeSupabase({ user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: {} } })
  render(<App client={client} />)
  expect(await screen.findByRole('form', { name: 'Senha nova' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/nova-senha')
  await waitFor(() => expect(auth.setSession).toHaveBeenCalledWith({ access_token: 'AT', refresh_token: 'RT' }))
  await userEvent.type(screen.getByLabelText('Senha nova', { selector: 'input' }), 'novasenha1')
  await userEvent.click(screen.getByRole('button', { name: 'Trocar a senha' }))
  expect(auth.updateUser).toHaveBeenCalledWith({ password: 'novasenha1' })
  expect(await screen.findByRole('status')).toHaveTextContent('Senha trocada.')
})

it('link vencido explica e volta para entrar', async () => {
  window.location.hash = '#error=access_denied&error_code=otp_expired&error_description=x'
  const { client } = fakeSupabase()
  render(<App client={client} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Este link já foi usado ou expirou.')
  await userEvent.click(screen.getByRole('button', { name: 'Voltar para entrar' }))
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
})

it('a janela do player não pede login', async () => {
  window.location.hash = '#/player'
  const { client } = fakeSupabase()
  render(<App client={client} />)
  await waitFor(() => expect(screen.queryByRole('form', { name: 'Entrar' })).toBeNull())
})

it('dados de antes das contas: pergunta se leva para a conta', async () => {
  localStorage.setItem('aniradar:list:v1', JSON.stringify({ '1': { id: 1, title: 'A', cover: '', status: 'WATCHING', progress: 1, score: null, totalEpisodes: 12, updatedAt: 1 } }))
  const { client } = fakeSupabase({ user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: { name: 'Vini' } } })
  window.location.hash = '#/torrents'
  render(<App client={client} />)
  expect(await screen.findByText('Levar a lista e o progresso deste computador para esta conta?')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Levar para esta conta' }))
  await waitFor(() => expect(screen.queryByText('Levar a lista e o progresso deste computador para esta conta?')).toBeNull())
  expect(JSON.parse(localStorage.getItem('aniradar:list:v1')!)).toHaveProperty('1')
})

it('conta antiga pega os add-ons padrão sem duplicar', async () => {
  const { client, defaults } = fakeSupabase({ user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: {} } })
  defaults.data = [
    {
      kind: 'addons',
      data: [
        { id: 't', name: 'Torrentio', manifestUrl: 'https://torrentio.strem.fun/manifest.json', base: 'https://torrentio.strem.fun' },
        { id: 'b', name: 'Brazuca', manifestUrl: 'https://b.example/manifest.json', base: 'https://b.example' },
      ],
    },
  ]
  window.location.hash = '#/torrents'
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Usar os add-ons padrão' }))
  expect(await screen.findByText('2 add-ons adicionados.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Usar os add-ons padrão' }))
  expect(await screen.findByText('Você já tem todos os add-ons padrão.')).toBeInTheDocument()
})

it('sem internet e com o acesso vencido, abre com a conta guardada', async () => {
  localStorage.setItem('sb-teste-auth-token', JSON.stringify({ user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: { name: 'Vini' } } }))
  const { client } = fakeSupabase({ sessionError: new AuthRetryableFetchError('Failed to fetch', 0) })
  render(<App client={client} />)
  expect(await screen.findByText('Vini')).toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Entrar' })).toBeNull()
})

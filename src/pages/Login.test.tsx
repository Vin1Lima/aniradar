import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearCache } from '../api/anilist'
import App from '../App'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { fakeSupabase } from '../test/fakeSupabase'
import { TERMS_VERSION } from '../lib/legal'

const CONSENT = /Li e aceito os/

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
  // sem marcar o aceite dos termos, não cria
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('marque que leu e aceita')
  expect(auth.signUp).not.toHaveBeenCalled()
  const consent = screen.getByRole('checkbox', { name: CONSENT })
  expect(consent).not.toBeChecked()
  await userEvent.click(consent)
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(auth.signUp).toHaveBeenCalledWith({
    email: 'ana@exemplo.com',
    password: 'abcdefgh',
    options: { data: { name: 'Ana', terms_version: TERMS_VERSION, terms_accepted_at: expect.any(String) } },
  })
  expect(await screen.findByText('Ana')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
})

it('senha nova precisa de 8 caracteres', async () => {
  const { client, auth } = fakeSupabase()
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('tab', { name: 'Criar conta' }))
  await userEvent.type(screen.getByLabelText('Nome'), 'Ana')
  await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com')
  await userEvent.type(screen.getByLabelText('Senha'), 'abcdefg')
  await userEvent.click(screen.getByRole('checkbox', { name: CONSENT }))
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(auth.signUp).not.toHaveBeenCalled()
  await userEvent.type(screen.getByLabelText('Senha'), 'h')
  await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(auth.signUp).toHaveBeenCalledOnce()
})

it('com confirmação de e-mail ligada, avisa para confirmar', async () => {
  const { client } = fakeSupabase({ confirm: true })
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('tab', { name: 'Criar conta' }))
  await userEvent.type(screen.getByLabelText('Nome'), 'Ana')
  await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com')
  await userEvent.type(screen.getByLabelText('Senha'), 'abcdefgh')
  await userEvent.click(screen.getByRole('checkbox', { name: CONSENT }))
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
  // o meio do token diz de quem é a conta
  const token = `x.${btoa(JSON.stringify({ email: 'vini@exemplo.com' }))}.y`
  window.location.hash = `#access_token=${token}&refresh_token=RT&type=recovery&expires_in=3600`
  const { client, auth } = fakeSupabase({ user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: {} } })
  render(<App client={client} />)
  expect(await screen.findByRole('form', { name: 'Senha nova' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/nova-senha')
  // abrir o link não troca de conta sozinho: só ao confirmar, sabendo qual é
  expect(screen.getByText('vini@exemplo.com')).toBeInTheDocument()
  expect(auth.setSession).not.toHaveBeenCalled()
  await userEvent.type(screen.getByLabelText('Senha nova', { selector: 'input' }), 'novasenha1')
  await userEvent.click(screen.getByRole('button', { name: 'Trocar a senha' }))
  expect(auth.setSession).toHaveBeenCalledWith({ access_token: token, refresh_token: 'RT' })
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

it('a Política de privacidade abre por cima do cadastro sem perder o que foi digitado', async () => {
  const { client } = fakeSupabase()
  render(<App client={client} />)
  await userEvent.click(await screen.findByRole('tab', { name: 'Criar conta' }))
  await userEvent.type(screen.getByLabelText('Nome'), 'Ana')
  await userEvent.click(screen.getAllByRole('link', { name: 'Política de privacidade' })[0])
  const sheet = screen.getByRole('dialog', { name: 'Política de privacidade' })
  expect(sheet).toHaveTextContent('Seus direitos')
  expect(sheet).toHaveTextContent('Estados Unidos')
  await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByLabelText('Nome')).toHaveValue('Ana')
})

it('Política e Termos abrem pelo endereço sem entrar', async () => {
  window.location.hash = '#/termos'
  const { client } = fakeSupabase()
  render(<App client={client} />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Termos de uso' })).toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Entrar' })).toBeNull()
})

it('conta sem o aceite dos termos atuais precisa aceitar antes de abrir o app', async () => {
  const { client, auth } = fakeSupabase({
    user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: { name: 'Vini' } },
    noTerms: true,
  })
  render(<App client={client} />)
  const form = await screen.findByRole('form', { name: 'Termos e privacidade' })
  expect(form).toBeInTheDocument()
  expect(screen.queryByText('Minha lista')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Marque que leu e aceita')
  await userEvent.click(screen.getByRole('checkbox', { name: CONSENT }))
  await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  expect(auth.updateUser).toHaveBeenCalledWith({
    data: { terms_version: TERMS_VERSION, terms_accepted_at: expect.any(String) },
  })
  expect(await screen.findByText('Vini')).toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Termos e privacidade' })).toBeNull()
})

it('Minha conta: troca o nome, baixa os dados e exclui a conta', async () => {
  localStorage.setItem('aniradar:list:v1', JSON.stringify({}))
  const { client, auth } = fakeSupabase({ user: { id: 'u1', email: 'vini@exemplo.com', user_metadata: { name: 'Vini' } } })
  const { from } = client
  const sala = { app_id: '123456789012345678', sala: 'a-b', updated_at: '2026-12-25T00:00:00Z' }
  const room = { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: sala, error: null }) }) }) }
  client.from = ((table: string) => (table === 'salas_discord' ? room : from(table))) as unknown as typeof from
  window.location.hash = '#/conta'
  const created: Blob[] = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => (created.push(b), 'blob:x'), revokeObjectURL: () => {} }))
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  render(<App client={client} />)

  const nameInput = await screen.findByLabelText('Nome')
  await userEvent.clear(nameInput)
  await userEvent.type(nameInput, 'Vinicius')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar nome' }))
  expect(auth.updateUser).toHaveBeenCalledWith({ data: { name: 'Vinicius' } })
  expect(await screen.findByRole('status')).toHaveTextContent('Nome salvo.')

  await userEvent.click(screen.getByRole('button', { name: 'Baixar meus dados' }))
  await waitFor(() => expect(click).toHaveBeenCalled())
  const json = JSON.parse(await created[0].text())
  expect(json.conta).toMatchObject({ id: 'u1', email: 'vini@exemplo.com', nome: 'Vinicius', termos_aceitos: TERMS_VERSION })
  expect(json).toHaveProperty('copia_neste_computador.list')
  expect(json.sala_do_discord).toEqual(sala)

  await userEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
  expect(screen.getByText('Isso não tem volta.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Excluir de vez' }))
  expect(client.rpc).toHaveBeenCalledWith('delete_my_account')
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
  expect(localStorage.getItem('aniradar:list:v1')).toBeNull()
  click.mockRestore()
})

it('Manter conectado vem marcado; desmarcado, a sessão some ao fechar o app', async () => {
  const { client, auth } = fakeSupabase()
  render(<App client={client} />)
  const box = await screen.findByRole('checkbox', { name: 'Manter conectado' })
  expect(box).toBeChecked()
  await userEvent.click(box)
  await userEvent.type(screen.getByLabelText('E-mail'), 'vini@exemplo.com')
  await userEvent.type(screen.getByLabelText('Senha'), 'segredo123')
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  expect(auth.signInWithPassword).toHaveBeenCalled()
  expect(localStorage.getItem('vistream:remember:v1')).toBe('0')
})

it('sem Manter conectado, ao abrir de novo sem sessão, apaga a cópia local da conta', async () => {
  localStorage.setItem('vistream:remember:v1', '0')
  localStorage.setItem('aniradar:list:v1', JSON.stringify({ x: 1 }))
  localStorage.setItem('vistream:sync:v1', JSON.stringify({ userId: 'u1', pending: {}, seen: {} }))
  const { client } = fakeSupabase()
  render(<App client={client} />)
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
  expect(localStorage.getItem('aniradar:list:v1')).toBeNull()
  expect(localStorage.getItem('vistream:sync:v1')).toBeNull()
  expect(screen.getByRole('checkbox', { name: 'Manter conectado' })).not.toBeChecked()
})

it('sem Manter conectado mas com mudanças não enviadas, guarda a cópia local', async () => {
  localStorage.setItem('vistream:remember:v1', '0')
  localStorage.setItem('aniradar:list:v1', JSON.stringify({ x: 1 }))
  localStorage.setItem('vistream:sync:v1', JSON.stringify({ userId: 'u1', pending: { list: 1 }, seen: {} }))
  const { client } = fakeSupabase()
  render(<App client={client} />)
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
  expect(localStorage.getItem('aniradar:list:v1')).not.toBeNull()
})

it('link de senha que já não vale: avisa ao confirmar e não troca nada', async () => {
  window.location.hash = '#access_token=AT&refresh_token=RT&type=recovery'
  const { client, auth } = fakeSupabase()
  auth.setSession.mockResolvedValueOnce({ error: { message: 'expired' } } as never)
  render(<App client={client} />)
  await userEvent.type(await screen.findByLabelText('Senha nova', { selector: 'input' }), 'novasenha1')
  await userEvent.click(screen.getByRole('button', { name: 'Trocar a senha' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Este link não vale mais.')
  expect(auth.updateUser).not.toHaveBeenCalled()
  // e dá para sair daqui e pedir outro
  await userEvent.click(screen.getByRole('button', { name: 'Voltar para entrar' }))
  expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument()
})

import { expect, it, vi } from 'vitest'
import { findRoom } from './room.js'

const rooms = { find: '/.proxy/conta/rest/v1/rpc/sala_aberta', key: 'publica', path: '/.proxy/sala/' }
const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response)

it('pergunta a sala do aplicativo e devolve por onde chegar nela', async () => {
  const get = answer('uma-duas-tres')
  expect(await findRoom(rooms, '123456789012345678', get)).toBe('/.proxy/sala/uma-duas-tres')
  expect(get).toHaveBeenCalledWith('/.proxy/conta/rest/v1/rpc/sala_aberta?p_app=123456789012345678&apikey=publica', {
    headers: { apikey: 'publica' },
    cache: 'no-store',
  })
})

it('sem sala aberta: null; resposta estranha não vira endereço', async () => {
  expect(await findRoom(rooms, '1', answer(null))).toBeNull()
  expect(await findRoom(rooms, '1', answer('../../outro'))).toBeNull()
  expect(await findRoom(rooms, '1', answer({ sala: 'x' }))).toBeNull()
})

it('servidor com erro: avisa, para tentar de novo', async () => {
  await expect(findRoom(rooms, '1', answer('x', false))).rejects.toThrow()
})

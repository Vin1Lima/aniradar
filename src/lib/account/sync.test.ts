import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { addAddon } from '../addons'
import { loadList, saveList, type ListEntry } from '../list'
import { saveResume } from '../resume'
import { SYNC_KEYS, type Defaults, type SyncKind } from './data'
import type { Remote, RemoteRow } from './remote'
import { savePrefs } from '../prefs'
import { createSync, LEGACY_KEY, OWNER_KEY, STATE_KEY } from './sync'

/** Supabase de mentira: guarda as linhas e aceita só edições mais novas, como put_user_data. */
function fakeRemote(rows: RemoteRow[] = [], owner = false) {
  const db = new Map(rows.map((r) => [r.kind, r]))
  let offline = false
  const remote = {
    fetchAll: vi.fn(async (kinds?: SyncKind[]) => {
      if (offline) throw new Error('rede')
      return [...db.values()].filter((r) => !kinds || kinds.includes(r.kind))
    }),
    put: vi.fn(async (kind: SyncKind, data: unknown, editedAt: string) => {
      if (offline) throw new Error('rede')
      const cur = db.get(kind)
      if (cur && Date.parse(cur.updated_at) >= Date.parse(editedAt)) return false
      db.set(kind, { kind, data, updated_at: editedAt })
      return true
    }),
    isOwner: vi.fn(async () => owner),
    putDefaults: vi.fn(async (_d: Defaults) => {}),
    fetchDefaults: vi.fn(async () => ({})),
  } satisfies Remote
  return { remote, db, setOffline: (v: boolean) => (offline = v) }
}

const entry = (id: number, updatedAt: number): ListEntry => ({
  id,
  title: `Anime ${id}`,
  cover: '',
  status: 'WATCHING',
  progress: 1,
  score: null,
  totalEpisodes: 12,
  updatedAt,
})
const listJson = () => JSON.parse(localStorage.getItem(SYNC_KEYS.list) ?? '{}') as Record<string, unknown>

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

it('primeiro login: os dados de antes das contas ficam à parte e a conta aparece no lugar', async () => {
  localStorage.setItem(SYNC_KEYS.list, JSON.stringify({ '1': entry(1, 5) }))
  const { remote } = fakeRemote([{ kind: 'list', data: { '2': entry(2, 9) }, updated_at: '2026-12-20T00:00:00Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  expect(Object.keys(listJson())).toEqual(['2'])
  expect(sync.status().legacy).toBe(true)
  expect(JSON.parse(localStorage.getItem(LEGACY_KEY)!).list).toHaveProperty('1')
  sync.stop()
})

it('levar para esta conta junta tudo e envia', async () => {
  localStorage.setItem(SYNC_KEYS.list, JSON.stringify({ '1': entry(1, 5) }))
  const { remote, db } = fakeRemote([{ kind: 'list', data: { '2': entry(2, 9) }, updated_at: '2026-12-20T00:00:00Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  await sync.adoptLegacy()
  expect(Object.keys(listJson()).sort()).toEqual(['1', '2'])
  expect(sync.status().legacy).toBe(false)
  await vi.advanceTimersByTimeAsync(2000)
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['1', '2'])
  expect(sync.status().pending).toBe(0)
  sync.stop()
})

it('cópia local de outra conta é apagada antes de baixar', async () => {
  localStorage.setItem(OWNER_KEY, 'outra')
  localStorage.setItem(SYNC_KEYS.list, JSON.stringify({ '1': entry(1, 5) }))
  const sync = createSync({ remote: fakeRemote().remote, userId: 'u1' })
  await sync.start()
  expect(listJson()).toEqual({})
  expect(sync.status().legacy).toBe(false)
  sync.stop()
})

it('junta mudanças seguidas num envio; a posição do vídeo espera 15 s', async () => {
  const { remote } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '1': entry(1, 1) })
  await vi.advanceTimersByTimeAsync(500)
  saveList(localStorage, { '1': entry(1, 2) })
  await vi.advanceTimersByTimeAsync(500)
  saveList(localStorage, { '1': entry(1, 3) })
  await vi.advanceTimersByTimeAsync(1999)
  expect(remote.put).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(remote.put).toHaveBeenCalledTimes(1)
  expect(remote.put.mock.calls[0][0]).toBe('list')

  saveResume('Ep 1', 300, 1400)
  await vi.advanceTimersByTimeAsync(14_000)
  expect(remote.put).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1000)
  expect(remote.put).toHaveBeenLastCalledWith('resume', expect.objectContaining({ 'Ep 1': expect.anything() }), expect.any(String))
  sync.stop()
})

it('gravação da janela do player (evento storage) também vai para a conta', async () => {
  const { remote } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  // de outra aba: apagar, ou outros tipos, não contam (só repetiriam o que já veio da conta)
  window.dispatchEvent(new StorageEvent('storage', { key: SYNC_KEYS.resume, newValue: null }))
  window.dispatchEvent(new StorageEvent('storage', { key: SYNC_KEYS.list, newValue: '{}' }))
  expect(sync.status().pending).toBe(0)
  window.dispatchEvent(new StorageEvent('storage', { key: SYNC_KEYS.resume, newValue: '{}' }))
  expect(sync.status().pending).toBe(1)
  // a aparência da legenda também se muda no player
  window.dispatchEvent(new StorageEvent('storage', { key: SYNC_KEYS.prefs, newValue: '{}' }))
  expect(sync.status().pending).toBe(2)
  sync.stop()
})

it('outro aparelho mudou a conta: junta por item em vez de um apagar o outro', async () => {
  const { remote, db } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '1': entry(1, 1) })
  // hora do servidor até à frente da nossa: o relógio não decide quem perde a lista
  db.set('list', { kind: 'list', data: { '9': entry(9, 1) }, updated_at: '2026-12-21T13:00:00Z' })
  await sync.flush()
  expect(Object.keys(listJson()).sort()).toEqual(['1', '9'])
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['1', '9'])
  expect(sync.status().pending).toBe(0)
  sync.stop()
})

it('sem internet nos dois lados: ao voltar, ficam as mudanças de ambos', async () => {
  const { remote, db, setOffline } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  setOffline(true)
  saveList(localStorage, { '1': entry(1, 1) })
  saveResume('Ep 1', 300, 1400)
  await sync.flush()
  expect(sync.status()).toMatchObject({ pending: 2, offline: true })
  setOffline(false)
  db.set('list', { kind: 'list', data: { '9': entry(9, 1) }, updated_at: '2026-12-21T11:00:00Z' })
  db.set('resume', { kind: 'resume', data: { 'Ep 2': { time: 60, duration: 1400, at: 1 } }, updated_at: '2026-12-21T11:00:00Z' })
  await sync.pull()
  // baixar não passa por cima do que ainda não foi enviado
  expect(listJson()).toHaveProperty('1')
  expect(await sync.flush()).toBe(true)
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['1', '9'])
  expect(Object.keys(db.get('resume')!.data as object).sort()).toEqual(['Ep 1', 'Ep 2'])
  sync.stop()
})

it('tirar da lista num aparelho não volta quando o outro envia', async () => {
  const both = { '1': entry(1, 1), '2': entry(2, 1) }
  const { remote, db } = fakeRemote([{ kind: 'list', data: both, updated_at: '2026-12-20T00:00:00Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '2': entry(2, 1) }) // tirou o 1
  await sync.flush()
  expect(Object.keys(loadList(localStorage))).toEqual(['2'])
  // o outro aparelho ainda tinha o 1 e mandou a lista dele por cima
  db.set('list', { kind: 'list', data: { ...both, '3': entry(3, 1) }, updated_at: '2026-12-21T12:30:00Z' })
  saveList(localStorage, { ...loadList(localStorage), '4': entry(4, 1) })
  await sync.flush()
  expect(Object.keys(loadList(localStorage)).sort()).toEqual(['2', '3', '4'])
  sync.stop()
})

it('nos add-ons, que não têm hora por item, fica a edição mais nova', async () => {
  const { remote, db } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  addAddon(localStorage, { id: 'a', name: 'A', manifestUrl: 'https://a.example/manifest.json', base: 'https://a.example' })
  const other = [{ id: 'b', name: 'B', manifestUrl: 'https://b.example/manifest.json', base: 'https://b.example' }]
  db.set('addons', { kind: 'addons', data: other, updated_at: '2026-12-21T13:00:00Z' })
  await sync.flush()
  expect(JSON.parse(localStorage.getItem(SYNC_KEYS.addons)!)).toEqual(other)
  expect(sync.status().pending).toBe(0)
  sync.stop()
})

it('a internet voltou: envia e também baixa', async () => {
  const { remote, db } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  db.set('list', { kind: 'list', data: { '9': entry(9, 1) }, updated_at: '2026-12-21T12:10:00Z' })
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(listJson()).toHaveProperty('9'))
  sync.stop()
})

it('conta do dono: mudar add-ons atualiza o padrão, sem chave de serviço pago', async () => {
  const { remote } = fakeRemote([], true)
  const sync = createSync({ remote, userId: 'dono' })
  await sync.start()
  addAddon(localStorage, {
    id: 't',
    name: 'Torrentio',
    manifestUrl: 'https://torrentio.strem.fun/realdebrid=K|language=portuguese/manifest.json',
    base: 'https://torrentio.strem.fun/realdebrid=K|language=portuguese',
  })
  await sync.flush()
  expect(remote.putDefaults).toHaveBeenCalledTimes(2)
  expect(remote.putDefaults.mock.calls[1][0].addons[0].manifestUrl).toBe(
    'https://torrentio.strem.fun/language=portuguese/manifest.json',
  )
  sync.stop()
})

it('dono que acabou de ser marcado: o padrão sai dos add-ons dele já ao entrar', async () => {
  const { remote } = fakeRemote(
    [{ kind: 'addons', data: [{ id: 'b', name: 'B', manifestUrl: 'https://b.example/manifest.json', base: 'https://b.example' }], updated_at: '2026-12-20T00:00:00Z' }],
    true,
  )
  const sync = createSync({ remote, userId: 'dono' })
  await sync.start()
  expect(remote.putDefaults).toHaveBeenCalledTimes(1)
  expect(remote.putDefaults.mock.calls[0][0].addons.map((a) => a.manifestUrl)).toEqual(['https://b.example/manifest.json'])
  sync.stop()
})

it('conta comum não mexe no padrão', async () => {
  const { remote } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  addAddon(localStorage, { id: 'a', name: 'A', manifestUrl: 'https://a.example/manifest.json', base: 'https://a.example' })
  await sync.flush()
  expect(remote.putDefaults).not.toHaveBeenCalled()
  sync.stop()
})

it('sair sem internet não apaga nada; com internet limpa o computador', async () => {
  const { remote, setOffline } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '1': entry(1, 1) })
  setOffline(true)
  expect(await sync.signOut()).toBe(false)
  expect(Object.keys(listJson())).toEqual(['1'])
  setOffline(false)
  expect(await sync.signOut()).toBe(true)
  expect(localStorage.getItem(SYNC_KEYS.list)).toBeNull()
  expect(localStorage.getItem(STATE_KEY)).toBeNull()
  expect(localStorage.getItem(OWNER_KEY)).toBeNull()
})

it('primeiro download falhou: não pergunta dos dados antigos nem envia por cima da conta', async () => {
  localStorage.setItem(SYNC_KEYS.list, JSON.stringify({ '1': entry(1, 5) }))
  const { remote, db, setOffline } = fakeRemote([{ kind: 'list', data: { '2': entry(2, 9) }, updated_at: '2026-12-20T00:00:00Z' }], true)
  setOffline(true)
  const sync = createSync({ remote, userId: 'dono' })
  await sync.start()
  expect(sync.status()).toMatchObject({ legacy: false, offline: true })
  expect(await sync.adoptLegacy()).toBe(false)
  // dono sem a conta baixada: não publica um padrão vazio
  expect(remote.putDefaults).not.toHaveBeenCalled()

  // editou antes de a conta chegar: ao baixar, junta em vez de substituir
  saveList(localStorage, { '3': entry(3, 7) })
  setOffline(false)
  expect(await sync.flush()).toBe(true)
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['2', '3'])
  expect(sync.status().legacy).toBe(true)
  vi.setSystemTime(new Date('2026-12-21T12:01:00Z'))
  expect(await sync.adoptLegacy()).toBe(true)
  await sync.flush()
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['1', '2', '3'])
  sync.stop()
})

it('posição do vídeo gravada a cada 5 s vai a cada 15 s enquanto toca', async () => {
  const { remote } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  for (let t = 5; t <= 30; t += 5) {
    saveResume('Ep 1', 100 + t, 1400)
    await vi.advanceTimersByTimeAsync(5000)
  }
  expect(remote.put.mock.calls.filter((c) => c[0] === 'resume')).toHaveLength(2)
  sync.stop()
})

it('edição feita durante o envio não se perde', async () => {
  const { remote, db } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  remote.put.mockImplementationOnce(async () => {
    // outro aparelho gravou bem na hora, e aqui houve mais uma edição
    db.set('list', { kind: 'list', data: { '9': entry(9, 1) }, updated_at: '2026-12-21T13:00:00Z' })
    vi.setSystemTime(new Date('2026-12-21T12:00:05Z'))
    saveList(localStorage, { ...loadList(localStorage), '5': entry(5, 1) })
    return false
  })
  saveList(localStorage, { '1': entry(1, 1) })
  await sync.flush()
  await sync.flush()
  expect(Object.keys(loadList(localStorage)).sort()).toEqual(['1', '5', '9'])
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['1', '5', '9'])
  expect(sync.status().pending).toBe(0)
  sync.stop()
})

it('sair mesmo assim, sem internet, limpa o computador', async () => {
  const { remote, setOffline } = fakeRemote()
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '1': entry(1, 1) })
  setOffline(true)
  expect(await sync.signOut(true)).toBe(true)
  expect(localStorage.getItem(SYNC_KEYS.list)).toBeNull()
})

it('preferências diferentes mudadas em dois aparelhos: ficam as duas', async () => {
  const { remote, db } = fakeRemote([{ kind: 'prefs', data: { ptDub: true, skipAuto: true }, updated_at: '2026-12-20T00:00:00Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  // o PC guardou a legenda, com o relógio à frente; este celular ainda não baixou
  db.set('prefs', { kind: 'prefs', data: { ptDub: true, skipAuto: true, sub: { size: 'large' } }, updated_at: '2026-12-21T13:00:00Z' })
  savePrefs(localStorage, { ptDub: false })
  await sync.flush()
  // desligar o pular sozinho (tirado aqui) também vale; a legenda do PC continua
  const all = { ptDub: false, sub: { size: 'large' } }
  expect(db.get('prefs')?.data).toEqual(all)
  expect(JSON.parse(localStorage.getItem(SYNC_KEYS.prefs)!)).toEqual(all)
  expect(sync.status().pending).toBe(0)
  // o mesmo campo nos dois: fica o que se mudou aqui por último, e o resto continua
  savePrefs(localStorage, { ptDub: true, sub: { size: 'large' } })
  await sync.flush()
  expect(db.get('prefs')?.data).toEqual({ ptDub: true, sub: { size: 'large' } })
  sync.stop()
})

it('banco ainda sem o tipo "prefs": a preferência fica pendente e a lista continua indo para a conta', async () => {
  const { remote, db } = fakeRemote()
  const put = remote.put.getMockImplementation()!
  remote.put.mockImplementation(async (kind, data, editedAt) => {
    if (kind === 'prefs') throw Object.assign(new Error('violates check constraint "user_data_kind_check"'), { code: '23514' })
    return put(kind, data, editedAt)
  })
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  savePrefs(localStorage, { ptDub: true })
  await sync.flush()
  saveList(localStorage, { '1': entry(1, 1) })
  await sync.flush()
  expect(Object.keys(db.get('list')?.data as object)).toEqual(['1'])
  // o banco recusou o tipo (não é falta de internet): sem aviso de "Sem internet"
  expect(sync.status()).toMatchObject({ offline: false, pending: 0, rejected: ['prefs'] })
  // sair apagaria o que a conta não aceitou: só confirmando
  expect(await sync.signOut()).toBe(false)
  expect(localStorage.getItem(SYNC_KEYS.prefs)).not.toBeNull()
  expect(await sync.signOut(true)).toBe(true)
})

it('tipo recusado volta a ser enviado na próxima vez (o banco pode ter mudado)', async () => {
  const { remote, db } = fakeRemote()
  const put = remote.put.getMockImplementation()!
  let accepts = false
  remote.put.mockImplementation(async (kind, data, editedAt) => {
    if (kind === 'prefs' && !accepts) throw Object.assign(new Error('check'), { code: '23514' })
    return put(kind, data, editedAt)
  })
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  savePrefs(localStorage, { ptDub: true })
  await sync.flush()
  accepts = true
  await sync.flush()
  expect(db.get('prefs')?.data).toEqual({ ptDub: true })
  sync.stop()
})

it('dois aparelhos enviando ao mesmo tempo: nenhuma mudança se perde', async () => {
  const { remote, db } = fakeRemote([{ kind: 'list', data: {}, updated_at: '2026-12-20T00:00:00.000Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '1': entry(1, Date.now()) })
  // o outro aparelho grava entre a leitura e a gravação deste, com uma mudança feita um pouco antes
  const put = remote.put.getMockImplementation()!
  remote.put.mockImplementationOnce(async (...args) => {
    db.set('list', { kind: 'list', data: { '2': entry(2, Date.now() - 500) }, updated_at: '2026-12-20T00:00:00.001Z' })
    return put(...args)
  })
  await sync.flush()
  expect(Object.keys(db.get('list')!.data as object).sort()).toEqual(['1', '2'])
  expect(Object.keys(listJson()).sort()).toEqual(['1', '2'])
  expect(sync.status().pending).toBe(0)
  sync.stop()
})

it('a posição do vídeo baixa só as posições, não a conta inteira a cada 15 s', async () => {
  const { remote } = fakeRemote([{ kind: 'list', data: {}, updated_at: '2026-12-20T00:00:00Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  remote.fetchAll.mockClear()
  saveResume('Ep 1', 700, 1400)
  await sync.flush()
  expect(remote.fetchAll.mock.calls).toEqual([[['resume']]])
  sync.stop()
})

it('outro aparelho ganhou todas as tentativas: envia de novo sozinho', async () => {
  const { remote, db } = fakeRemote([{ kind: 'list', data: {}, updated_at: '2026-12-20T00:00:00.000Z' }])
  const sync = createSync({ remote, userId: 'u1' })
  await sync.start()
  saveList(localStorage, { '1': entry(1, Date.now()) })
  for (let i = 0; i < 3; i++) remote.put.mockResolvedValueOnce(false)
  await sync.flush()
  expect(sync.status().pending).toBe(1)
  await vi.advanceTimersByTimeAsync(2000)
  expect(db.get('list')!.data).toHaveProperty('1')
  expect(sync.status().pending).toBe(0)
  sync.stop()
})

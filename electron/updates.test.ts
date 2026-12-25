// @vitest-environment node
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateState } from '../src/lib/updateState.ts'

/** O autoUpdater do electron-updater, só com o que o app usa. */
class FakeUpdater extends EventEmitter {
  autoDownload = true
  autoInstallOnAppQuit = true
  logger: unknown = undefined
  /** o electron-updater liga isto ao instalar e, se falhar, recusa as próximas tentativas */
  quitAndInstallCalled = false
  checkForUpdates = vi.fn(async () => null)
  downloadUpdate = vi.fn(async () => [])
  install = vi.fn((_silent: boolean, _runAfter: boolean) => true)
}

const app = { getVersion: () => '0.10.1', isPackaged: true, quit: vi.fn() }
let updater: FakeUpdater

vi.mock('electron', () => ({ app }))
vi.mock('electron-updater', () => ({
  default: {
    get autoUpdater() {
      return updater
    },
  },
}))

type Handler = (...args: unknown[]) => unknown

async function setup() {
  updater = new FakeUpdater()
  const updates = await import('./updates.ts')
  const handlers = new Map<string, Handler>()
  const sent: UpdateState[] = []
  const win = { webContents: { send: (_channel: string, s: UpdateState) => sent.push(s), once: vi.fn() } }
  let videoOpen = false
  updates.setupUpdates(
    () => win as never,
    ((channel: string, fn: Handler) => handlers.set(channel, fn)) as never,
    () => videoOpen,
  )
  const call = (channel: string) => handlers.get(channel)!()
  /** a pessoa viu o aviso e clicou em "Atualizar agora" */
  const accept = async () => {
    updater.emit('update-available', { version: '0.11.0' })
    await call('update:download')
  }
  const downloaded = () => updater.emit('update-downloaded', { version: '0.11.0' })
  /** o que roda "daqui a pouco" (o app fechando para instalar) */
  const settle = () => vi.advanceTimersByTime(1)
  return {
    ...updates,
    call,
    accept,
    downloaded,
    settle,
    sent,
    state: () => call('update:state') as UpdateState,
    openVideo: (open: boolean) => (videoOpen = open),
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  app.quit.mockClear()
})
afterEach(() => vi.useRealTimers())

describe('a pessoa aceitou atualizar', () => {
  it('sem vídeo aberto: ao terminar de baixar, instala, fecha e reabre o app', async () => {
    const u = await setup()
    await u.accept()
    expect(updater.downloadUpdate).toHaveBeenCalled()
    u.downloaded()
    u.settle()
    expect(updater.install).toHaveBeenCalledWith(true, true)
    expect(app.quit).toHaveBeenCalledTimes(1)
  })

  it('o download termina com um vídeo aberto: não reinicia no meio do episódio; instala quando o player fecha', async () => {
    const u = await setup()
    await u.accept()
    u.openVideo(true)
    u.downloaded()
    u.settle()
    expect(updater.install).not.toHaveBeenCalled()
    expect(app.quit).not.toHaveBeenCalled()
    expect(u.state()).toMatchObject({ status: 'ready', version: '0.11.0' })

    u.openVideo(false)
    u.installAfterVideo()
    u.settle()
    expect(updater.install).toHaveBeenCalledWith(true, true)
    expect(app.quit).toHaveBeenCalledTimes(1)
  })

  it('o download termina com um vídeo aberto e a pessoa fecha o app: instala ao fechar, sem reabrir', async () => {
    const u = await setup()
    await u.accept()
    u.openVideo(true)
    u.downloaded()
    u.installOnQuit()
    expect(updater.install.mock.calls).toEqual([[true, false]])
    expect(app.quit).not.toHaveBeenCalled()
  })

  it('o player fecha com o download ainda no meio: nada acontece até ele terminar', async () => {
    const u = await setup()
    await u.accept()
    u.openVideo(true)
    updater.emit('download-progress', { percent: 40 })
    u.openVideo(false)
    u.installAfterVideo()
    u.settle()
    expect(updater.install).not.toHaveBeenCalled()
    expect(app.quit).not.toHaveBeenCalled()
    u.downloaded()
    u.settle()
    expect(updater.install).toHaveBeenCalledWith(true, true)
  })
})

it('fechar o player sem atualização nenhuma em jogo não instala nem fecha o app', async () => {
  const u = await setup()
  u.installAfterVideo()
  updater.emit('update-available', { version: '0.11.0' })
  u.installAfterVideo()
  u.settle()
  expect(updater.install).not.toHaveBeenCalled()
  expect(app.quit).not.toHaveBeenCalled()
})

describe('o instalador não abre', () => {
  it('avisa com um erro (em vez de ficar em "Instalando…") e não fecha o app', async () => {
    const u = await setup()
    updater.install.mockReturnValueOnce(false)
    await u.accept()
    u.downloaded()
    u.settle()
    expect(app.quit).not.toHaveBeenCalled()
    expect(u.state()).toMatchObject({ status: 'error', version: '0.11.0', percent: 100 })
    expect(u.state().error).toBeTruthy()
    expect(u.sent.at(-1)).toMatchObject({ status: 'error' })
  })

  it('dá para tentar de novo: a segunda tentativa instala', async () => {
    const u = await setup()
    updater.install.mockImplementationOnce(() => {
      updater.quitAndInstallCalled = true
      return false
    })
    await u.accept()
    u.downloaded()
    u.settle()
    // "Atualizar agora" de novo, no aviso de erro
    await u.call('update:download')
    expect(u.state().status).toBe('downloading')
    // o electron-updater recusaria esta tentativa se continuasse achando que já está instalando
    expect(updater.quitAndInstallCalled).toBe(false)
    u.downloaded()
    u.settle()
    expect(updater.install).toHaveBeenCalledTimes(2)
    expect(app.quit).toHaveBeenCalledTimes(1)
  })

  it('falhou ao fechar o app: a próxima tentativa de instalar ao fechar não fica bloqueada', async () => {
    const u = await setup()
    updater.install.mockReturnValueOnce(false)
    await u.accept()
    u.openVideo(true)
    u.downloaded()
    u.installOnQuit()
    expect(updater.install).toHaveBeenCalledTimes(1)
    // baixada de novo, com o vídeo ainda aberto
    await u.call('update:download')
    u.downloaded()
    u.installOnQuit()
    expect(updater.install.mock.calls).toEqual([
      [true, false],
      [true, false],
    ])
  })
})

it('rodando do código não há atualização: fica desligada', async () => {
  app.isPackaged = false
  try {
    const u = await setup()
    expect(u.state().status).toBe('disabled')
    expect(updater.listenerCount('update-downloaded')).toBe(0)
  } finally {
    app.isPackaged = true
  }
})

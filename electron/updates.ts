// Atualização automática: procura uma versão nova nas releases do GitHub, baixa em segundo plano
// e instala quando a pessoa pede (botão "Reiniciar e atualizar") ou ao fechar o app.
import { app, ipcMain, type BrowserWindow } from 'electron'
import updaterPkg from 'electron-updater'
import type { UpdateState } from '../src/lib/updateState.ts'

const { autoUpdater } = updaterPkg

const FIRST_CHECK_MS = 8_000
const EVERY_MS = 4 * 60 * 60 * 1000

let state: UpdateState = { status: 'idle', current: app.getVersion() }
let installing = false

export function setupUpdates(getWindow: () => BrowserWindow | null) {
  const set = (next: Partial<UpdateState>) => {
    state = { ...state, ...next }
    getWindow()?.webContents.send('update:state', state)
  }

  ipcMain.handle('update:state', () => state)
  ipcMain.handle('update:check', () => check())
  ipcMain.handle('update:install', () => installNow())

  // só o app instalado se atualiza; rodando do código (npm run app) não há o que trocar
  if (!app.isPackaged) {
    state = { ...state, status: 'disabled' }
    return
  }

  autoUpdater.autoDownload = true
  // o ViStream fecha por conta própria (limpa os torrents e sai com app.exit): a instalação ao
  // fechar é chamada à mão em installOnQuit
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = null

  autoUpdater.on('checking-for-update', () => set({ status: 'checking', error: undefined }))
  autoUpdater.on('update-not-available', () => set({ status: 'latest', checkedAt: Date.now() }))
  autoUpdater.on('update-available', (info) => set({ status: 'downloading', version: info.version, percent: 0 }))
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info.version, percent: 100 }))
  autoUpdater.on('error', (err) => {
    // sem internet ou sem release publicada: tenta de novo na próxima rodada, sem incomodar
    if (state.status !== 'ready') set({ status: 'error', error: err?.message ?? String(err) })
  })

  async function check() {
    if (state.status === 'downloading' || state.status === 'ready') return state
    try {
      await autoUpdater.checkForUpdates()
    } catch {
      // o evento "error" já contou
    }
    return state
  }

  setTimeout(() => void check(), FIRST_CHECK_MS)
  setInterval(() => void check(), EVERY_MS)
}

function runInstaller(runAfter: boolean): boolean {
  if (installing || state.status !== 'ready') return false
  installing = true
  // install() existe no instalador do Windows (NSIS); silencioso, sem perguntar a pasta de novo
  const updater = autoUpdater as unknown as { install(isSilent: boolean, isForceRunAfter: boolean): boolean }
  return updater.install(true, runAfter)
}

/** Botão "Reiniciar e atualizar": abre o instalador, fecha o app e reabre na versão nova. */
function installNow() {
  if (!runInstaller(true)) return false
  setImmediate(() => app.quit())
  return true
}

/** Ao fechar o app com uma versão já baixada: instala em silêncio, sem reabrir. */
export function installOnQuit() {
  runInstaller(false)
}

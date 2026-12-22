// Atualização automática: a cada abertura (e a cada 4 horas) procura uma versão nova nas releases
// do GitHub e pergunta à pessoa se quer atualizar. Se ela aceita, baixa, instala e reabre o app.
import { app, type BrowserWindow, type IpcMain } from 'electron'
import updaterPkg from 'electron-updater'
import type { UpdateState } from '../src/lib/updateState.ts'

const { autoUpdater } = updaterPkg

const EVERY_MS = 4 * 60 * 60 * 1000

let state: UpdateState = { status: 'idle', current: app.getVersion() }
let installing = false
/** a pessoa aceitou: assim que terminar de baixar, instala e reabre */
let installWhenReady = false

/** [handle]: o ipcMain.handle que só atende as páginas do app. */
export function setupUpdates(getWindow: () => BrowserWindow | null, handle: IpcMain['handle']) {
  const set = (next: Partial<UpdateState>) => {
    state = { ...state, ...next }
    getWindow()?.webContents.send('update:state', state)
  }

  handle('update:state', () => state)
  handle('update:check', () => check())
  handle('update:download', () => download())
  handle('update:install', () => installNow())

  // só o app instalado se atualiza; rodando do código (npm run app) não há o que trocar
  if (!app.isPackaged) {
    state = { ...state, status: 'disabled' }
    return
  }

  // baixa só depois que a pessoa diz que quer
  autoUpdater.autoDownload = false
  // o ViStream fecha por conta própria (limpa os torrents e sai com app.exit): a instalação ao
  // fechar é chamada à mão em installOnQuit
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = null

  autoUpdater.on('checking-for-update', () => set({ status: 'checking', error: undefined }))
  autoUpdater.on('update-not-available', () => set({ status: 'latest', checkedAt: Date.now() }))
  autoUpdater.on('update-available', (info) =>
    set({ status: 'available', version: info.version, percent: undefined, checkedAt: Date.now() }),
  )
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => {
    set({ status: 'ready', version: info.version, percent: 100 })
    if (installWhenReady) installNow()
  })
  autoUpdater.on('error', (err) => {
    // sem internet ou sem release publicada: tenta de novo na próxima abertura, sem incomodar
    if (state.status === 'downloading') installWhenReady = false
    if (state.status !== 'ready') set({ status: 'error', error: err?.message ?? String(err) })
  })

  async function check() {
    if (state.status === 'downloading' || state.status === 'ready' || state.status === 'checking') return state
    try {
      await autoUpdater.checkForUpdates()
    } catch {
      // o evento "error" já contou
    }
    return state
  }

  async function download() {
    if (state.status === 'ready') return installNow()
    if (state.status !== 'available' && state.status !== 'error') return false
    installWhenReady = true
    set({ status: 'downloading', percent: 0, error: undefined })
    try {
      await autoUpdater.downloadUpdate()
    } catch {
      // o evento "error" já contou
    }
    return true
  }

  // procura assim que a tela termina de abrir, a cada abertura do app
  const win = getWindow()
  if (win) win.webContents.once('did-finish-load', () => void check())
  else void check()
  setInterval(() => void check(), EVERY_MS)
}

function runInstaller(runAfter: boolean): boolean {
  if (installing || state.status !== 'ready') return false
  installing = true
  // install() existe no instalador do Windows (NSIS); silencioso, sem perguntar a pasta de novo
  const updater = autoUpdater as unknown as { install(isSilent: boolean, isForceRunAfter: boolean): boolean }
  return updater.install(true, runAfter)
}

/** Instala a versão baixada, fecha o app e reabre na versão nova. */
function installNow() {
  if (!runInstaller(true)) return false
  setImmediate(() => app.quit())
  return true
}

/** Ao fechar o app com uma versão já baixada: instala em silêncio, sem reabrir. */
export function installOnQuit() {
  runInstaller(false)
}

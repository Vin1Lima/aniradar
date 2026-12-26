// Processo principal do ViStream para Windows: abre a janela, liga o ajudante de torrent
// por dentro (sem "npm run torrent") e controla o mpv, que toca os vídeos.
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, Menu, app, clipboard, dialog, ipcMain, net, protocol, screen, session, shell } from 'electron'
import type { IpcMainInvokeEvent, Rectangle } from 'electron'
import { createWebTorrentEngine } from '../helper/engine.ts'
import { DEFAULT_ORIGINS } from '../helper/http.ts'
import { createHelperServer } from '../helper/server.ts'
import type { Engine } from '../helper/types.ts'
import { readEnvFile, startEraiAddon, type RunningAddon } from '../erai-addon/start.ts'
import { MpvController, findMpv } from './mpv.ts'
import { createParty } from './party/index.ts'
import { allowPermission, cleanParts, dropDefaultMenu, headerText, isAppUrl, playableUrl } from './guard.ts'
import { installAfterVideo, installOnQuit, setupUpdates } from './updates.ts'
import type { MpvEvent, PlayOptions } from './mpv.ts'
import type { PlayerCommand } from '../src/lib/playerState.ts'
import { cleanFit } from '../src/lib/fit.ts'
import { cleanSubStyle } from '../src/lib/subStyle.ts'
import type { SkipInfo } from '../src/lib/desktop.ts'

const SCHEME = 'app'
const APP_ORIGIN = `${SCHEME}://aniradar`
// só rodando do código: o app instalado nunca abre outro endereço no lugar das telas
const DEV_URL = app.isPackaged ? undefined : process.env.ANIRADAR_DEV_URL

// sem o menu padrão do Electron e os atalhos dele (F11, Ctrl+R, Ctrl+Shift+I, zoom): ver dropDefaultMenu
dropDefaultMenu(Menu, DEV_URL)

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
])

// Os dados (lista, add-ons, feeds) ficam na pasta da época do AniRadar: trocar o nome não apaga nada.
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'aniradar'))

// uma janela só: abrir de novo traz a que já está aberta
const primary = app.requestSingleInstanceLock()
if (!primary) app.quit()

let win: BrowserWindow | null = null
let helperUrl = ''
const torrentDir = path.join(app.getPath('temp'), 'aniradar-app-torrents')
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')

const wipe = () => rm(torrentDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })

// criados só na instância principal: uma segunda que está fechando não liga o torrent nem limpa a pasta
let engine: Engine | null = null
let server: Server | null = null

async function startHelper(): Promise<void> {
  engine = createWebTorrentEngine(torrentDir)
  const srv = createHelperServer({ engine, origins: [APP_ORIGIN, ...(DEV_URL ? DEFAULT_ORIGINS : [])] })
  server = srv
  await wipe()
  await mkdir(torrentDir, { recursive: true })
  await new Promise<void>((resolve, reject) => {
    srv.once('error', reject)
    // porta livre qualquer: não briga com um "npm run torrent" aberto
    srv.listen(0, '127.0.0.1', () => resolve())
  })
  helperUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
}

// Add-on da Erai-raws, fonte embutida dos animes. O login fica em erai-addon/.env (no projeto) ou
// em erai.env na pasta de dados do app. Se um "npm run erai" já estiver aberto, usa aquele.
let erai: RunningAddon | null = null

async function startErai(): Promise<void> {
  const inProject = path.join(app.getAppPath(), 'erai-addon', '.env')
  const envFile = existsSync(inProject) ? inProject : path.join(app.getPath('userData'), 'erai.env')
  const settings = readEnvFile(envFile)
  // sem login nem feed não acharia vídeo nenhum: deixa a porta livre para um "npm run erai" configurado
  if (!(settings.ERAI_USER && settings.ERAI_PASS) && !settings.ERAI_FEED && !settings.ERAI_TOKEN) return
  try {
    erai = await startEraiAddon({
      settings,
      cacheDir: path.join(app.getPath('userData'), 'erai-cache'),
      log: (m) => console.log(`[erai] ${m}`),
    })
  } catch (err) {
    const e = err as NodeJS.ErrnoException
    console.log(e.code === 'EADDRINUSE' ? '[erai] já tem um add-on da Erai-raws aberto: o app usa ele.' : `[erai] ${e.message}`)
  }
}

async function readSettings(): Promise<{ mpvPath?: string }> {
  try {
    return JSON.parse(await readFile(settingsFile(), 'utf8'))
  } catch {
    return {}
  }
}

async function saveSettings(patch: { mpvPath?: string }) {
  const next = { ...(await readSettings()), ...patch }
  await mkdir(path.dirname(settingsFile()), { recursive: true })
  await writeFile(settingsFile(), JSON.stringify(next, null, 2))
}

/** Os programas que vêm no instalador (scripts/programas.mjs). */
const bundled = (file: string) => path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'programas', file)
// o mpv precisa do vulkan-1.dll, que falta em PC sem driver da placa de vídeo: por último, vale o que vem com o Electron
process.env.PATH = `${process.env.PATH ?? ''};${path.dirname(process.execPath)}`

async function locateMpv(): Promise<string | null> {
  const { mpvPath } = await readSettings()
  return findMpv({
    env: process.env,
    exists: existsSync,
    listDir: (dir) => readdirSync(dir),
    saved: mpvPath && existsSync(mpvPath) ? mpvPath : null,
    bundled: bundled('mpv.exe'),
  })
}

// o estado (tempo, buffer…) só interessa à janela do player; o resto vai também para o app
const mpv = new MpvController((ev: MpvEvent) => {
  if (ev.type === 'state') player?.webContents.send('player:state', ev.state)
  else {
    win?.webContents.send('mpv:event', ev)
    player?.webContents.send('player:event', ev)
  }
})

// "Assistir com amigos": só abre quando a pessoa pede, no player
const party = createParty({
  dir: path.join(app.getPath('temp'), 'vistream-sala'),
  host: () => ({ state: mpv.current, opts: mpv.source }),
  mpvPath: locateMpv,
  cloudflared: bundled('cloudflared.exe'),
  onState: (s) => {
    player?.webContents.send('party:state', s)
    win?.webContents.send('party:state', s)
  },
})

/** O que a tela do player precisa saber do vídeo aberto. */
interface PlayerSession {
  title: string
  infoHash?: string
  /** chave para continuar de onde parou */
  resumeKey?: string
  start?: number
  detail?: string
  notice?: string
  next?: string
  searching?: boolean
}

const text = (v: unknown, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

// Janela do player: o mpv desenha o vídeo nela e a página transparente por cima desenha os
// controles. Enquanto ela está aberta, a janela do app fica escondida (como um player em tela).
let player: BrowserWindow | null = null
let playerSession: PlayerSession | null = null
let closeTimer: ReturnType<typeof setTimeout> | null = null
/** posição antes de maximizar: janela transparente não usa o maximizar do Windows */
let restoreBounds: Rectangle | null = null
/** janela transparente: o Electron não informa a tela cheia dela, então guardamos aqui */
let fullscreen = false
/** o app pediu para fechar (Parar): não precisa avisar o app de volta */
let closingByApp = false

const appUrl = (hash = '') => (DEV_URL ?? `${APP_ORIGIN}/index.html`) + hash

function windowState() {
  return { fullscreen, maximized: restoreBounds !== null }
}

function sendWindowState() {
  player?.webContents.send('player:window', windowState())
}

function guardNavigation(w: BrowserWindow) {
  // links de fora (Crunchyroll, MyAnimeList, magnet) abrem no navegador ou no cliente de torrent
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternal(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e, url) => {
    if (isAppUrl(url, DEV_URL)) return
    e.preventDefault()
    if (isExternal(url)) void shell.openExternal(url)
  })
}

function openPlayer(): BrowserWindow {
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = null
  if (player && !player.isDestroyed()) return player
  const maximized = win?.isMaximized() ?? false
  const bounds = win?.getNormalBounds() ?? { x: undefined, y: undefined, width: 1280, height: 760 }
  const p = new BrowserWindow({
    ...bounds,
    minWidth: 480,
    minHeight: 300,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    title: 'ViStream',
    show: false,
    webPreferences: {
      preload: path.join(app.getAppPath(), 'electron', 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  player = p
  restoreBounds = null
  fullscreen = false
  guardNavigation(p)
  p.once('ready-to-show', () => {
    if (maximized) {
      restoreBounds = p.getBounds()
      p.setBounds(screen.getDisplayMatching(restoreBounds).workArea)
    }
    p.show()
    p.focus()
    win?.hide()
    sendWindowState()
  })
  // a janela vai fechar (botão, Alt+F4, Voltar): o mpv para antes de ela sumir. Ele fecha junto com a janela
  // onde desenha; se isso chegasse antes do "closed", pareceria ter caído no meio do vídeo e seria reaberto
  p.on('close', () => mpv.stop())
  p.on('closed', () => {
    if (player === p) player = null
    const byApp = closingByApp
    closingByApp = false
    playerSession = null
    mpv.stop()
    mpv.resetSpeed()
    // fechado pelo usuário (botão, Alt+F4): o app para o torrent e volta a aparecer
    if (!byApp) win?.webContents.send('mpv:event', { type: 'closed' } satisfies MpvEvent)
    if (win) {
      win.show()
      win.focus()
      // versão nova que terminou de baixar durante o vídeo: agora pode instalar e reabrir.
      // (Sem a janela do app é ele todo fechando: aí quem instala, sem reabrir, é o installOnQuit)
      installAfterVideo()
    }
  })
  void p.loadURL(appUrl('#/player'))
  return p
}

/** Fecha o player daqui a pouco: se outra versão começar logo (troca automática), a janela fica. */
function closePlayerSoon() {
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = setTimeout(() => {
    closeTimer = null
    if (!player || player.isDestroyed()) return
    closingByApp = true
    player.close()
  }, 1000)
}

const fromPlayer = (e: IpcMainInvokeEvent) => !!player && e.sender === player.webContents

function windowHandle(w: BrowserWindow): string {
  const h = w.getNativeWindowHandle()
  return h.length >= 8 ? h.readBigUInt64LE().toString() : String(h.readUInt32LE())
}

function isExternal(url: string) {
  return /^(https?|magnet):/i.test(url)
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 420,
    minHeight: 500,
    backgroundColor: '#0e1a24',
    autoHideMenuBar: true,
    title: 'ViStream',
    webPreferences: {
      preload: path.join(app.getAppPath(), 'electron', 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // escondida enquanto o player está aberto, mas segue acompanhando o torrent (e trocando de versão)
      backgroundThrottling: false,
    },
  })
  guardNavigation(win)
  win.on('closed', () => {
    win = null
    mpv.stop()
    player?.destroy()
  })
  void win.loadURL(appUrl())
}

function serveApp() {
  const root = path.join(app.getAppPath(), 'dist')
  protocol.handle(SCHEME, (req) => {
    const { pathname } = new URL(req.url)
    const file = path.normalize(path.join(root, decodeURIComponent(pathname)))
    if (!file.startsWith(root + path.sep)) return new Response('Não encontrado', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

/**
 * O YouTube recusa tocar vídeo embutido (erro 153) quando o pedido não diz de que site veio, e
 * páginas app:// não mandam o Referer. Os trailers passam a dizer que vêm de um site https.
 */
export const EMBED_REFERER = 'https://vistream.app/'
function allowYouTubeEmbeds() {
  const filter = { urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] }
  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, done) => {
    const headers = { ...details.requestHeaders }
    if (!headers.Referer && !headers.referer) headers.Referer = EMBED_REFERER
    done({ requestHeaders: headers })
  })
}

/** Sites embutidos (trailers) não pedem câmera, microfone, local nem notificação. */
function limitPermissions() {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(allowPermission(permission)))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowPermission(permission))
}

/** Como ipcMain.handle, mas só atende as páginas do próprio app. */
const handle: typeof ipcMain.handle = (channel, listener) =>
  ipcMain.handle(channel, (e, ...args) => {
    if (!isAppUrl(e.senderFrame?.url, DEV_URL)) throw new Error('Pedido de fora do app.')
    return listener(e, ...args)
  })

ipcMain.on('helper-url', (e) => {
  e.returnValue = helperUrl
})
handle('mpv:status', async () => {
  const found = await locateMpv()
  return { found: !!found, path: found }
})
handle('mpv:choose', async () => {
  const res = await dialog.showOpenDialog(win!, {
    title: 'Onde está o mpv.exe?',
    properties: ['openFile'],
    filters: [{ name: 'mpv', extensions: ['exe'] }],
  })
  const file = res.filePaths[0]
  if (res.canceled || !file) return { found: !!(await locateMpv()) }
  await saveSettings({ mpvPath: file })
  return { found: true, path: file }
})
function showSession(session: PlayerSession): BrowserWindow {
  playerSession = session
  const p = openPlayer()
  p.setTitle(`${session.title} — ViStream`)
  p.webContents.send('player:session', session)
  sendParts()
  return p
}

/** Os trechos de pular do vídeo aberto. Podem chegar antes de o player abrir: ficam guardados pelo título. */
let skipInfo: SkipInfo | null = null
const currentParts = () => (skipInfo && skipInfo.title === playerSession?.title ? skipInfo : null)
function sendParts() {
  const info = currentParts()
  if (info && player && !player.isDestroyed()) player.webContents.send('player:parts', info)
}
handle('mpv:parts', (_e, info: SkipInfo) => {
  skipInfo = { title: text(info?.title) ?? 'ViStream', parts: cleanParts(info?.parts), auto: info?.auto === true }
  sendParts()
})

// o app escolheu uma versão: o player abre já, mostrando peers e carregamento (como no Stremio)
handle('mpv:prepare', async (_e, s: PlayerSession) => {
  // sem mpv o app mostra como instalar; não adianta abrir o player
  if (!(await locateMpv())) return
  mpv.stop()
  showSession({
    title: text(s?.title) ?? 'ViStream',
    infoHash: text(s?.infoHash, 64),
    resumeKey: text(s?.resumeKey),
    detail: text(s?.detail),
    notice: text(s?.notice),
    next: text(s?.next),
    searching: s?.searching === true,
  })
})

handle('mpv:play', async (_e, opts: PlayOptions & PlayerSession & { ua?: unknown; referer?: unknown }) => {
  const mpvPath = await locateMpv()
  if (!mpvPath) throw new Error('mpv não encontrado')
  const url = playableUrl(opts.url)
  if (!url) throw new Error('Este endereço de vídeo não é válido.')
  const title = text(opts.title) ?? 'ViStream'
  const start = typeof opts.start === 'number' && opts.start > 0 ? opts.start : undefined
  // mantém o que o prepare já mostrou (versão, aviso) se for o mesmo vídeo
  const kept = playerSession?.title === title ? playerSession : {}
  const p = showSession({
    ...kept,
    title,
    infoHash: text(opts.infoHash, 64),
    resumeKey: text(opts.resumeKey),
    start,
  })
  mpv.play(mpvPath, {
    url,
    title,
    subFiles: Array.isArray(opts.subFiles) ? opts.subFiles.flatMap((s) => playableUrl(s) ?? []) : [],
    wid: windowHandle(p),
    start,
    logFile: path.join(app.getPath('userData'), 'mpv.log'),
    dub: opts.dub === true,
    sub: cleanSubStyle(opts.sub),
    fit: cleanFit(opts.fit),
    userAgent: headerText(opts.ua),
    referer: playableUrl(opts.referer) ?? undefined,
  })
})
handle('mpv:stop', () => {
  mpv.stop()
  closePlayerSoon()
})
handle('mpv:show', () => {
  if (!player) return
  player.show()
  player.focus()
})

// pedidos da tela do player (só aceitos vindos dela)
handle('player:session', (e) => (fromPlayer(e) ? { session: playerSession, state: mpv.current, window: windowState(), parts: currentParts() } : null))
handle('player:command', (e, cmd: PlayerCommand) => {
  if (fromPlayer(e)) mpv.command(cmd)
})
// o próximo episódio é o app que sabe achar: o pedido vai para ele
handle('player:next', (e) => {
  if (fromPlayer(e)) win?.webContents.send('mpv:event', { type: 'next' })
})
handle('player:close', (e) => {
  if (fromPlayer(e)) player?.close()
})
handle('party:state', () => party.current)
handle('party:start', (e) => (fromPlayer(e) ? party.start() : undefined))
handle('party:stop', (e) => {
  if (fromPlayer(e)) party.stop()
})
handle('party:answer', (e, number, ok) => {
  if (fromPlayer(e) && typeof number === 'number') party.answer(number, ok === true)
})
handle('party:fixed', (_e, ok) => party.setFixed(ok === true))
handle('party:copy', (e) => {
  const { link } = party.current
  if (fromPlayer(e) && link) clipboard.writeText(link)
})
handle('player:window', (e, action: string) => {
  const p = player
  if (!p || !fromPlayer(e)) return
  const setFull = (on: boolean) => {
    fullscreen = on
    p.setFullScreen(on)
  }
  if (action === 'minimize') p.minimize()
  else if (action === 'fullscreen') setFull(!fullscreen)
  else if (action === 'exit-fullscreen') setFull(false)
  else if (action === 'maximize') {
    if (fullscreen) setFull(false)
    else if (restoreBounds) {
      p.setBounds(restoreBounds)
      restoreBounds = null
    } else {
      restoreBounds = p.getBounds()
      p.setBounds(screen.getDisplayMatching(restoreBounds).workArea)
    }
  }
  sendWindowState()
})

app.on('second-instance', () => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

app.whenReady().then(async () => {
  if (!primary) return
  try {
    await startHelper()
  } catch (err) {
    dialog.showErrorBox('ViStream', `Não consegui ligar o ajudante de torrent: ${(err as Error).message}`)
  }
  void startErai()
  serveApp()
  allowYouTubeEmbeds()
  limitPermissions()
  createWindow()
  setupUpdates(() => win, handle, () => player !== null)
})

app.on('window-all-closed', () => app.quit())

// ao sair: fecha o mpv, para o download e apaga os arquivos temporários
let cleaned = false
app.on('will-quit', (e) => {
  // versão nova já baixada: o instalador espera o app fechar e troca os arquivos
  installOnQuit()
  if (cleaned || !engine) return
  e.preventDefault()
  cleaned = true
  mpv.stop()
  party.stop()
  void erai?.stop()
  server?.close()
  server?.closeAllConnections()
  const giveUp = setTimeout(() => app.exit(0), 8000)
  void engine
    .destroy()
    .then(wipe)
    .catch(() => {})
    .finally(() => {
      clearTimeout(giveUp)
      app.exit(0)
    })
})

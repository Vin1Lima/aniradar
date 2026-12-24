// Ponte do app de Android: o plugin nativo "ViStream" se apresenta às telas como a ponte do app de
// desktop (window.aniradar). O ajudante de torrent e o player são os do celular; o resto das telas
// (DesktopPlayer, useAutoPlay, helper.ts) funciona sem saber que está no Android.
import type { DesktopBridge, MpvEvent, PlayerSession, SkipInfo } from './desktop'
import type { ExtensionsAppState } from './extensions'
import { saveResume } from './resume'
import type { UpdateState } from './updateState'

interface Handle {
  remove(): Promise<void>
}

/** Métodos e eventos do plugin nativo (android/app/.../ViStreamPlugin.kt). */
export interface ViStreamPlugin {
  helperUrl(): Promise<{ url: string }>
  prepare(session: PlayerSession): Promise<void>
  play(opts: Parameters<DesktopBridge['mpv']['play']>[0]): Promise<void>
  parts(info: SkipInfo): Promise<void>
  stop(): Promise<void>
  show(): Promise<void>
  updateState(): Promise<UpdateState>
  updateCheck(): Promise<UpdateState>
  updateDownload(): Promise<{ ok: boolean }>
  updateInstall(): Promise<{ ok: boolean }>
  extensionsState(): Promise<ExtensionsAppState>
  extensionsInstall(): Promise<{ ok: boolean }>
  addListener(event: 'mpv', cb: (ev: MpvEvent) => void): Promise<Handle>
  addListener(event: 'progress', cb: (p: { key: string; time: number; duration: number | null }) => void): Promise<Handle>
  addListener(event: 'update', cb: (s: UpdateState) => void): Promise<Handle>
  addListener(event: 'extensions', cb: (s: ExtensionsAppState) => void): Promise<Handle>
}

/** Liga um ouvinte do plugin e devolve a função de desligar (síncrona, como a ponte do desktop). */
function listen<T>(plugin: ViStreamPlugin, event: 'mpv' | 'progress' | 'update' | 'extensions', cb: (v: T) => void): () => void {
  let handle: Handle | null = null
  let off = false
  void (plugin.addListener as (e: string, c: (v: T) => void) => Promise<Handle>)(event, (v) => {
    if (!off) cb(v)
  }).then((h) => {
    handle = h
    if (off) void h.remove()
  })
  return () => {
    off = true
    void handle?.remove()
  }
}

export async function androidBridge(plugin: ViStreamPlugin): Promise<DesktopBridge> {
  const { url } = await plugin.helperUrl()
  // o player nativo manda a posição a cada 15 s e ao fechar: vira o ponto de retomada (e sincroniza)
  listen<{ key: string; time: number; duration: number | null }>(plugin, 'progress', (p) => {
    if (p?.key && Number.isFinite(p.time)) saveResume(p.key, p.time, p.duration ?? null)
  })
  return {
    desktop: true,
    platform: 'android',
    helperUrl: url,
    mpv: {
      status: async () => ({ found: true }),
      choose: async () => ({ found: true }),
      prepare: (session) => plugin.prepare(session),
      play: (opts) => plugin.play(opts),
      parts: (info) => plugin.parts(info),
      stop: () => plugin.stop(),
      show: () => plugin.show(),
      onEvent: (cb) => listen<MpvEvent>(plugin, 'mpv', cb),
    },
    // só a janela do player do desktop usa; no celular o player é nativo
    player: null as unknown as DesktopBridge['player'],
    updates: {
      state: () => plugin.updateState(),
      check: () => plugin.updateCheck(),
      download: async () => (await plugin.updateDownload()).ok,
      install: async () => (await plugin.updateInstall()).ok,
      onState: (cb) => listen<UpdateState>(plugin, 'update', cb),
    },
    extensions: {
      state: () => plugin.extensionsState(),
      install: async () => (await plugin.extensionsInstall()).ok,
      onState: (cb) => listen<ExtensionsAppState>(plugin, 'extensions', cb),
    },
  }
}

/**
 * No app de Android, põe a ponte em window.aniradar antes das telas carregarem (o endereço do
 * ajudante é lido quando helper.ts carrega). No site e no desktop não faz nada.
 */
export async function initAndroid(): Promise<void> {
  const { Capacitor, registerPlugin } = await import('@capacitor/core')
  if (Capacitor.getPlatform() !== 'android') return
  const plugin = registerPlugin<ViStreamPlugin>('ViStream')
  window.aniradar = await androidBridge(plugin)
}

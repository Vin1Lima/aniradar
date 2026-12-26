// O que o app de desktop (Electron) expõe para a página. No site, `desktop()` é null.

import type { ExtensionsAppState } from './extensions'
import type { Fit } from './fit'
import type { PartyState } from './party'
import type { MpvTrack, PlayerCommand, PlayerState } from './playerState'
import type { SkipPart } from './skip'
import type { SubStyle } from './subStyle'
import type { UpdateState } from './updateState'

export type { MpvTrack }

export type MpvEvent =
  /** o vídeo apareceu no player */
  | { type: 'started' }
  | { type: 'closed' }
  | { type: 'error'; message: string }
  /** o usuário pediu o próximo episódio no player */
  | { type: 'next' }

export interface MpvStatus {
  found: boolean
  path?: string | null
}

/** Trechos que dá para pular no vídeo com este título. */
export interface SkipInfo {
  title: string
  parts: SkipPart[]
  /** pular sozinho (o player do PC lê a preferência direto) */
  auto: boolean
}

/** O vídeo aberto no player, como o app o abriu. */
export interface PlayerSession {
  title: string
  infoHash?: string
  /** chave para continuar de onde parou */
  resumeKey?: string
  /** segundo onde o vídeo começou */
  start?: number
  /** a versão escolhida (fonte e nome do arquivo) */
  detail?: string
  /** aviso do app, como a troca automática de versão */
  notice?: string
  /** título do próximo episódio, se houver */
  next?: string
  /** o app ainda procura as versões deste vídeo */
  searching?: boolean
}

export interface PlayerWindowState {
  fullscreen: boolean
  maximized: boolean
}

export type PlayerWindowAction = 'minimize' | 'maximize' | 'fullscreen' | 'exit-fullscreen'

/** Só existe na janela do player. */
export interface PlayerBridge {
  session(): Promise<{
    session: PlayerSession | null
    state: PlayerState
    window: PlayerWindowState
    parts?: SkipInfo | null
  } | null>
  command(cmd: PlayerCommand): Promise<void>
  close(): Promise<void>
  /** pede ao app o próximo episódio */
  next(): Promise<void>
  window(action: PlayerWindowAction): Promise<void>
  onSession(cb: (s: PlayerSession) => void): () => void
  onState(cb: (s: PlayerState) => void): () => void
  onParts?(cb: (p: SkipInfo) => void): () => void
  onEvent(cb: (ev: MpvEvent | { type: 'state' }) => void): () => void
  onWindow(cb: (w: PlayerWindowState) => void): () => void
}

/** Só a janela do player usa. */
export interface PartyBridge {
  state(): Promise<PartyState>
  start(): Promise<void>
  stop(): Promise<void>
  /** a janela do app conta se conseguiu anotar o endereço na conta */
  fixed(ok: boolean): Promise<void>
  /** deixa entrar, ou não, a atividade com este número */
  answer(number: number, ok: boolean): Promise<void>
  /** copia o link dos convidados */
  copy(): Promise<void>
  onState(cb: (s: PartyState) => void): () => void
}

export interface DesktopBridge {
  desktop: true
  /** onde o app roda: Windows (Electron), Android (Capacitor) ou TV Samsung; pontes antigas não dizem */
  platform?: 'windows' | 'android' | 'tv'
  helperUrl: string
  /** só na TV: liga o serviço de torrent, que fecha sozinho quando ninguém usa. false: ele não abriu */
  wake?(): Promise<boolean>
  /** só na TV: false quando ela não deixa o serviço de torrent rodar (modelos antigos) */
  torrents?(): boolean
  /** só na TV: por que o serviço de torrent não abriu da última vez */
  torrentProblem?(): string | null
  mpv: {
    status(): Promise<MpvStatus>
    choose(): Promise<MpvStatus>
    /** abre o player já mostrando o carregamento, antes de o vídeo estar pronto */
    prepare(session: PlayerSession): Promise<void>
    /** dub: começar no áudio em português (opção "Preferir dublado"); sub: aparência da legenda; fit: a imagem na tela */
    play(opts: { url: string; title: string; subFiles?: string[]; infoHash?: string; resumeKey?: string; start?: number; dub?: boolean; sub?: SubStyle; fit?: Fit; ua?: string; referer?: string; hls?: boolean }): Promise<void>
    /** chegam depois do pedido de tocar, para não atrasar o vídeo */
    parts?(info: SkipInfo): Promise<void>
    stop(): Promise<void>
    /** traz a janela do player para a frente */
    show(): Promise<void>
    onEvent(cb: (ev: MpvEvent) => void): () => void
  }
  player: PlayerBridge
  /** só no PC: a sala "Assistir com amigos" */
  party?: PartyBridge
  /** só no app instalado de versões com atualização automática */
  updates?: {
    state(): Promise<UpdateState>
    check(): Promise<UpdateState>
    /** baixa a versão nova; quando termina, instala e reabre o app */
    download(): Promise<boolean>
    /** fecha o app, instala a versão baixada e abre de novo */
    install(): Promise<boolean>
    onState(cb: (s: UpdateState) => void): () => void
  }
  /** só no Android: o app à parte que roda as fontes em português */
  extensions?: {
    state(): Promise<ExtensionsAppState>
    /** baixa e abre o instalador do Android; o andamento chega por onState */
    install(): Promise<boolean>
    onState(cb: (s: ExtensionsAppState) => void): () => void
  }
}

declare global {
  interface Window {
    aniradar?: DesktopBridge
  }
}

export function desktop(): DesktopBridge | null {
  return typeof window !== 'undefined' && window.aniradar?.desktop ? window.aniradar : null
}

export const isTv = (): boolean => desktop()?.platform === 'tv'

/** Dá para tocar torrent neste aparelho? Só algumas TVs antigas não deixam. */
export const canTorrent = (): boolean => desktop()?.torrents?.() !== false

const LANGS: Record<string, string> = {
  'pt-br': 'Português (Brasil)',
  pob: 'Português (Brasil)',
  ptbr: 'Português (Brasil)',
  pt: 'Português',
  por: 'Português',
  en: 'Inglês',
  eng: 'Inglês',
  ja: 'Japonês',
  jpn: 'Japonês',
  es: 'Espanhol',
  spa: 'Espanhol',
  'es-419': 'Espanhol (América Latina)',
  fr: 'Francês',
  fre: 'Francês',
  fra: 'Francês',
  de: 'Alemão',
  ger: 'Alemão',
  deu: 'Alemão',
  it: 'Italiano',
  ita: 'Italiano',
  ru: 'Russo',
  rus: 'Russo',
  ar: 'Árabe',
  ara: 'Árabe',
  zh: 'Chinês',
  chi: 'Chinês',
  zho: 'Chinês',
  ko: 'Coreano',
  kor: 'Coreano',
}

/** "pt-BR" → "Português (Brasil)"; "en-US" → "Inglês"; desconhecido fica como veio. */
function langName(code: string): string {
  const c = code.toLowerCase()
  return LANGS[c] ?? LANGS[c.split(/[-_]/)[0]] ?? code
}

/** "Português (Brasil) · Legendas completas · ASS" */
export function trackLabel(t: MpvTrack): string {
  const lang = t.lang ? langName(t.lang) : null
  // título que já diz o idioma ("Inglês 5.1") dispensa repetir o idioma
  const titleHasLang = !!(lang && t.title?.toLowerCase().includes(lang.toLowerCase()))
  const parts = [titleHasLang ? null : lang, t.title && t.title !== lang ? t.title : null, t.codec?.toUpperCase()].filter(
    Boolean,
  )
  const text = parts.length > 0 ? parts.join(' · ') : `Faixa ${t.id}`
  return t.external ? `${text} (arquivo)` : text
}

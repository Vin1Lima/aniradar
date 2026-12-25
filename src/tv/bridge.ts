// A mesma ponte do PC e do Android (window.aniradar), feita para a TV: o player é o do aparelho, desenhado por
// cima da própria página, e o torrent vem do serviço que roda dentro da TV.
import type { DesktopBridge, MpvEvent, PlayerSession, SkipInfo } from '../lib/desktop'
import type { PlayerCommand } from '../lib/playerState'
import type { TvPlayer, TvPlayerEvents, TvView } from './player'
import type { TvService } from './service'

export interface TvScreen {
  /** null: o player está fechado */
  session: PlayerSession | null
  error: string | null
  skip: SkipInfo | null
}

/** O que a tela do player usa. */
export interface TvStore {
  get(): TvScreen
  view(): TvView
  subscribe(cb: () => void): () => void
  subscribeView(cb: () => void): () => void
  command(cmd: PlayerCommand): void
  /** a pessoa saiu do player */
  leave(): void
  /** a pessoa pediu o próximo episódio */
  next(): void
  hide(): void
  show(): void
}

/** O painel do vídeo anterior manda parar um pouco antes de o novo se apresentar: a tela espera por ele. */
const CLOSE_MS = 300

export function createTvBridge(
  makePlayer: (events: TvPlayerEvents) => TvPlayer,
  service: TvService,
  helperUrl: string,
): { bridge: DesktopBridge; store: TvStore } {
  let screen: TvScreen = { session: null, error: null, skip: null }
  let watchers: (() => void)[] = []
  let handlers: ((ev: MpvEvent) => void)[] = []
  let closing: ReturnType<typeof setTimeout> | undefined

  const set = (changes: Partial<TvScreen>) => {
    screen = { ...screen, ...changes }
    for (const cb of watchers.slice()) cb()
  }
  const emit = (ev: MpvEvent) => {
    for (const cb of handlers.slice()) cb(ev)
  }
  const player = makePlayer({
    onStarted: () => emit({ type: 'started' }),
    onError: (message) => {
      set({ error: message })
      emit({ type: 'error', message })
    },
  })

  const bridge: DesktopBridge = {
    desktop: true,
    platform: 'tv',
    helperUrl,
    wake: () => service.wake(),
    torrents: () => service.supported(),
    torrentProblem: () => service.problem(),
    mpv: {
      status: async () => ({ found: true }),
      choose: async () => ({ found: true }),
      async prepare(session) {
        clearTimeout(closing)
        // o vídeo anterior para já: o torrent dele está saindo
        player.close()
        set({ session, error: null, skip: screen.skip?.title === session.title ? screen.skip : null })
      },
      async play({ url, title, subFiles, start, dub, infoHash, resumeKey, ua }) {
        clearTimeout(closing)
        const same = screen.session?.title === title ? screen.session : null
        set({ session: { ...same, title, infoHash, resumeKey, start, searching: false }, error: null })
        player.open({ url, title, subFiles, start, dub, ua })
      },
      async parts(info) {
        set({ skip: info })
      },
      async stop() {
        player.close()
        clearTimeout(closing)
        // na troca de versão, o app manda parar e logo prepara a próxima: a tela não pode piscar
        closing = setTimeout(() => set({ session: null, error: null, skip: null }), CLOSE_MS)
      },
      show: async () => {},
      onEvent(cb) {
        handlers.push(cb)
        return () => {
          handlers = handlers.filter((h) => h !== cb)
        }
      },
    },
    // a janela separada do player só existe no Windows
    player: null as unknown as DesktopBridge['player'],
  }

  const store: TvStore = {
    get: () => screen,
    view: () => player.get(),
    subscribe(cb) {
      watchers.push(cb)
      return () => {
        watchers = watchers.filter((w) => w !== cb)
      }
    },
    subscribeView: (cb) => player.subscribe(cb),
    command: (cmd) => player.command(cmd),
    leave() {
      clearTimeout(closing)
      player.close()
      set({ session: null, error: null, skip: null })
      emit({ type: 'closed' })
    },
    next: () => emit({ type: 'next' }),
    hide: () => player.hide(),
    show: () => player.show(),
  }
  return { bridge, store }
}

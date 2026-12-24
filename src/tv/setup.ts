// Monta a ponte da TV antes de qualquer tela carregar (o helper.ts lê o endereço do serviço ao ser lido).
import { createAvPlay } from './avplay'
import { createTvBridge } from './bridge'
import { createFocus } from './focus'
import { createHtmlVideo } from './html'
import { createKeys } from './keys'
import { createTvPlayer } from './player'
import { createService } from './service'
import { avplay, awake, exit, launchService, registerKeys } from './tizen'
import type { Tv } from './tv'

// no PC, o servidor de teste repassa os pedidos ao serviço
const helperUrl = /^https?:$/.test(location.protocol) ? location.origin : 'http://127.0.0.1:8787'

/** O lugar do vídeo, atrás da página: a TV só mostra o AVPlay onde existe este objeto. */
function makeVideo() {
  const el = document.createElement(avplay ? 'object' : 'video')
  el.id = 'tv-video'
  if (avplay) (el as HTMLObjectElement).type = 'application/avplayer'
  document.body.insertBefore(el, document.body.firstChild)
  return avplay ? createAvPlay(avplay) : createHtmlVideo(el as HTMLVideoElement)
}

const service = createService({
  launch: launchService,
  online: () =>
    Promise.race([
      fetch(`${helperUrl}/status`).then<boolean | string>((r) => (r.ok ? true : r.json().then((d: { error?: string }) => d.error || false))),
      new Promise<boolean>((r) => setTimeout(() => r(false), 1500)),
    ]).catch(() => false),
})
const { bridge, store } = createTvBridge((events) => createTvPlayer(makeVideo(), events), service, helperUrl)
window.aniradar = bridge

const keys = createKeys()
keys.listen()
registerKeys()
// já abre o serviço: quando a pessoa escolher o que assistir, ele está pronto
void service.wake()

export const tv: Tv = { store, keys, focus: createFocus(), awake, exit }

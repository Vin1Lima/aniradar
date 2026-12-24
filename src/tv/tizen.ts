// A TV em si: o que o Tizen e a Samsung oferecem ao app. Fora da TV (teste no PC) nada disto existe.
import type { AvPlayApi } from './avplay'
import { MEDIA_KEYS } from './keys'

interface TizenApi {
  application: {
    getCurrentApplication(): { exit(): void }
    launch(id: string, ok?: () => void, err?: (e: unknown) => void): void
    launchAppControl(control: unknown, id: string, ok?: () => void, err?: (e: unknown) => void): void
  }
  ApplicationControl: new (operation: string, uri: null, mime: string, category: null, data: unknown[]) => unknown
  ApplicationControlData: new (key: string, value: string[]) => unknown
  tvinputdevice?: { registerKeyBatch(keys: string[], ok?: () => void, err?: () => void): void; registerKey(key: string): void }
}
interface WebApis {
  avplay?: AvPlayApi
  appcommon?: { setScreenSaver(state: unknown, ok?: () => void, err?: () => void): void; AppCommonScreenSaverState: Record<string, unknown> }
}

const { tizen, webapis } = window as unknown as { tizen?: TizenApi; webapis?: WebApis }

/** o mesmo do tv/config.xml */
const SERVICE_ID = 'ViStreamTV.Service'

export const avplay = webapis?.avplay ?? null

/** Pede à TV para abrir o serviço de torrent; recusa se ela não deixar. */
export const launchService: (() => Promise<void>) | null = tizen
  ? () =>
      new Promise((resolve, reject) => {
        const simple = () => {
          try {
            tizen.application.launch(SERVICE_ID, resolve, reject)
          } catch (err) {
            reject(err)
          }
        }
        try {
          const data = new tizen.ApplicationControlData('caller', ['ForegroundApp'])
          const control = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/pick', null, 'image/jpeg', null, [data])
          tizen.application.launchAppControl(control, SERVICE_ID, resolve, simple)
        } catch {
          simple()
        }
      })
  : null

/** As setas, OK e Voltar já chegam; tocar, pausar e avançar só para quem pede. */
export function registerKeys() {
  const input = tizen?.tvinputdevice
  if (!input) return
  const oneByOne = () => {
    for (const key of MEDIA_KEYS) {
      try {
        input.registerKey(key)
      } catch {
        // este controle não tem a tecla
      }
    }
  }
  try {
    input.registerKeyBatch(MEDIA_KEYS, undefined, oneByOne)
  } catch {
    oneByOne()
  }
}

export function awake(on: boolean) {
  const common = webapis?.appcommon
  if (!common) return
  try {
    common.setScreenSaver(common.AppCommonScreenSaverState[on ? 'SCREEN_SAVER_OFF' : 'SCREEN_SAVER_ON'], () => {}, () => {})
  } catch {
    // sem isto, só o protetor de tela pode aparecer
  }
}

/** Reabre o app (na versão nova, se uma foi baixada). */
export function restart() {
  location.reload()
}

export function exit() {
  if (tizen) tizen.application.getCurrentApplication().exit()
  else location.reload()
}

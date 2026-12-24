// Serviço do ViStream na TV: liga junto com o app e desliga sozinho quando ninguém mais usa.
import './oldNode.ts'
import { createTvEngine } from './engine.ts'
import { createTvServer } from './server.ts'

declare const tizen: { application: { getCurrentApplication(): { exit(): void } } } | undefined

const PORT = 8787
/** memória para o vídeo: cabe nas TVs mais simples e dá uns 40 s de folga num 1080p comum */
const LIMIT = 48 * 1024 * 1024
/** sem nenhum pedido por este tempo, o serviço se desliga */
const SLEEP_MS = 10 * 60 * 1000

let server: ReturnType<typeof createTvServer> | null = null
let engine: ReturnType<typeof createTvEngine> | null = null
let sleep: ReturnType<typeof setTimeout> | null = null
let retry: ReturnType<typeof setTimeout> | null = null

function stop() {
  if (sleep) clearTimeout(sleep)
  if (retry) clearTimeout(retry)
  if (engine) void engine.destroy()
  if (server) server.close()
  server = null
  engine = null
}

function rest() {
  if (sleep) clearTimeout(sleep)
  sleep = setTimeout(() => {
    stop()
    if (typeof tizen !== 'undefined') tizen.application.getCurrentApplication().exit()
  }, SLEEP_MS)
}

function start() {
  if (server) return
  engine = createTvEngine({ limit: LIMIT })
  const own = createTvServer({ engine })
  server = own
  own.on('request', rest)
  own.on('error', () => {
    // a porta ainda é de um serviço que está fechando: tenta de novo
    retry = setTimeout(() => {
      if (server === own) own.listen(PORT, '127.0.0.1')
    }, 1500)
  })
  own.listen(PORT, '127.0.0.1')
  rest()
}

// a queda de uma conexão qualquer não pode derrubar o serviço no meio do vídeo
process.on('uncaughtException', (err) => console.error('[serviço]', err && err.stack))

export const onStart = start
/** as TVs chamam isto a cada pedido do app para ligar o serviço */
export const onRequest = start
export const onStop = stop
export const onExit = stop

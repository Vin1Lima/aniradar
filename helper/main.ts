import { rm, mkdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createWebTorrentEngine } from './engine.ts'
import { DEFAULT_ORIGINS } from './http.ts'
import { createHelperServer } from './server.ts'

const HOST = '127.0.0.1'
const port = Number(process.env.ANIRADAR_PORT) || 8787
const extraOrigins = (process.env.ANIRADAR_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean)
const origins = [...DEFAULT_ORIGINS, ...extraOrigins]
const dir = path.join(os.tmpdir(), 'aniradar-torrents')

const wipe = () => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })

const engine = createWebTorrentEngine(dir)
const server = createHelperServer({ engine, origins })

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`A porta ${port} já está em uso (o ajudante já está aberto?).`)
  } else {
    console.error(err.message)
  }
  process.exit(1)
})

server.listen(port, HOST, async () => {
  // Só depois de conseguir a porta: se outro ajudante já estiver aberto, a pasta é dele.
  // Aqui some o que sobrou de uma execução que não fechou direito.
  await wipe()
  await mkdir(dir, { recursive: true })
  console.log(`Ajudante do AniRadar ligado em http://${HOST}:${port}`)
  console.log(`Aceita pedidos de: ${origins.join(', ')}`)
  console.log(`Arquivos temporários em: ${dir}`)
  console.log('Ctrl+C para encerrar (apaga os arquivos baixados).')
})

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  console.log('\nEncerrando e apagando os arquivos temporários…')
  server.close()
  server.closeAllConnections()
  const giveUp = setTimeout(() => process.exit(0), 8000)
  try {
    await engine.destroy()
    await wipe()
  } catch (err) {
    console.error('Não consegui apagar tudo:', (err as Error).message)
  }
  clearTimeout(giveUp)
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

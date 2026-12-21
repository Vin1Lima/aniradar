// Add-on da Erai-raws para o Stremio e para o ViStream.
//   npm run erai
// Configuração em erai-addon/.env (veja .env.example); variáveis de ambiente têm prioridade.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSettings, startEraiAddon } from './start.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const settings = loadSettings(path.join(here, '.env'))
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`)

try {
  const addon = await startEraiAddon({
    settings,
    cacheDir: process.env.ERAI_CACHE || path.join(here, '.cache'),
    seedFile: path.join(here, 'seed', 'catalog.json'),
    log,
  })
  const stop = async () => {
    await addon.stop()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
} catch (err) {
  const e = err as NodeJS.ErrnoException
  console.error(e.code === 'EADDRINUSE' ? 'A porta do add-on já está em uso (ele já está aberto?).' : e.message)
  process.exit(1)
}

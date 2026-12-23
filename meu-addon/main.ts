// Add-on do seu site para o ViStream e o Stremio.
//   npm run meu-addon
// O link do site ("linkDoSite"), o nome e o filtro de dublados ficam em meu-addon/config.json.
// Num servidor, as variáveis MEU_ADDON_* valem no lugar deles (veja o README).
// Além do site, entrega a lista de "linkDaLista" ou, sem ela, a de meu-addon/torrents.json.
import { copyFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLookup } from './names.ts'
import { createMyAddon } from './server.ts'
import { readSettings, type Config, type Settings } from './settings.ts'
import { createSite } from './site.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`)

// primeira vez: começa com os exemplos
for (const name of ['config', 'torrents']) {
  const file = path.join(here, `${name}.json`)
  if (!existsSync(file)) await copyFile(path.join(here, `${name}.exemplo.json`), file)
}

let config: Config
try {
  config = JSON.parse((await readFile(path.join(here, 'config.json'), 'utf8')).replace(/^\uFEFF/, ''))
} catch {
  console.error('meu-addon/config.json tem um erro: confira vírgulas e aspas.')
  process.exit(1)
}
let settings: Settings
try {
  settings = readSettings(config, process.env)
} catch (err) {
  console.error((err as Error).message)
  process.exit(1)
}
const { linkDoSite: siteLink, linkDaLista: link, host, port, key } = settings
const url = `http://127.0.0.1:${port}/manifest.json`
const source = link || path.join(here, 'torrents.json')

async function load(): Promise<string> {
  if (!link) return readFile(source, 'utf8')
  const res = await fetch(source, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`o site respondeu com erro ${res.status}.`)
  return res.text()
}

const site = siteLink
  ? createSite({
      url: siteLink,
      lookup: createLookup(settings.apelidos),
      onlyDubbed: settings.soDublados,
      allDubbed: settings.tudoDublado,
      maxPages: settings.maximoDePaginas,
      cacheFile: path.join(process.env.MEU_ADDON_CACHE || here, '.site.json'),
      log,
    })
  : undefined

const server = createMyAddon({ load, log, name: settings.nome, onlyDubbed: settings.soDublados, site, key })
server.on('error', (err: NodeJS.ErrnoException) => {
  console.error(err.code === 'EADDRINUSE' ? `A porta ${port} já está em uso (o add-on já está aberto?).` : err.message)
  process.exit(1)
})
// sem MEU_ADDON_HOST, só este computador acessa
server.listen(port, host, () => {
  console.log(`\nSite: ${siteLink || 'nenhum (preencha "linkDoSite" em meu-addon/config.json)'}\nLista: ${source}\nCole no ViStream: ${key ? 'https://SEU-SERVIDOR/SUA-CHAVE/manifest.json' : url}\n`)
  // já lê a lista, para mostrar aqui o que estiver errado nela
  void fetch(url).catch(() => {})
  void site?.start()
})

// Liga o add-on da Erai-raws: usado pelo "npm run erai" e pelo app de desktop.
import { existsSync, readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { parseEnv } from 'node:util'
import { Catalog } from './catalog.ts'
import { EraiClient, feedQueryFrom } from './client.ts'
import { createAddonServer } from './server.ts'

export const ERAI_PORT = 7010

export interface EraiSettings {
  ERAI_USER?: string
  ERAI_PASS?: string
  ERAI_FEED?: string
  ERAI_TOKEN?: string
  ERAI_HOST?: string
  ERAI_PORT?: string
  ERAI_CRAWL?: string
  /** chave secreta no endereço, obrigatória para quem chega pelo túnel ou pela rede */
  ERAI_KEY?: string
}

/** Lê um arquivo .env (se existir) sem mexer no process.env. */
export function readEnvFile(file: string): EraiSettings {
  if (!existsSync(file)) return {}
  return parseEnv(readFileSync(file, 'utf8')) as EraiSettings
}

/**
 * Configuração do "npm run erai": erai-addon/.env, com as variáveis ERAI_* do ambiente por cima.
 * Serviços de hospedagem dizem a porta em PORT: vale como ERAI_PORT.
 */
export function loadSettings(envFile: string): EraiSettings {
  const fromEnv = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k.startsWith('ERAI_') && v)) as EraiSettings
  if (process.env.PORT && !fromEnv.ERAI_PORT) fromEnv.ERAI_PORT = process.env.PORT
  return { ...readEnvFile(envFile), ...fromEnv }
}

export interface RunningAddon {
  server: Server
  url: string
  stop: () => Promise<void>
}

export async function startEraiAddon(opts: {
  settings: EraiSettings
  cacheDir: string
  /** catálogo pronto para quando ainda não há cache (servidor novo) */
  seedFile?: string
  log?: (msg: string) => void
}): Promise<RunningAddon> {
  const s = opts.settings
  const log = opts.log ?? (() => {})
  const host = s.ERAI_HOST || '127.0.0.1'
  const port = Number(s.ERAI_PORT) || ERAI_PORT
  const key = s.ERAI_KEY?.trim() || undefined
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1'
  if (key && !/^[\w-]+$/.test(key)) {
    // "/", "+", "=" e espaços quebram o endereço https://…/CHAVE/manifest.json
    throw new Error('ERAI_KEY só pode ter letras, números, "-" e "_".')
  }
  if (!loopback && (!key || key.length < 16)) {
    // aberto para a rede ou para a internet, sem chave qualquer um usaria a sua conta da Erai-raws
    throw new Error('Para abrir o add-on fora deste computador, defina ERAI_KEY com uma chave secreta de pelo menos 16 caracteres.')
  }
  const client = new EraiClient({
    user: s.ERAI_USER || undefined,
    pass: s.ERAI_PASS || undefined,
    feedQuery: feedQueryFrom(s.ERAI_FEED || s.ERAI_TOKEN),
    debugDir: opts.cacheDir,
    log,
  })
  const catalog = new Catalog(client, opts.cacheDir, opts.seedFile)
  await catalog.load()

  // o servidor decide na hora se tem fonte: o token do feed pode aparecer depois do login
  const server = createAddonServer(catalog, { hasSource: () => client.hasLogin || client.hasFeed, log, key })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve()
    })
  })
  const url = `http://${host}:${port}/manifest.json`
  log(`Add-on Erai-raws em ${url}`)

  if (client.hasLogin) {
    try {
      await client.login()
      log('Login na Erai-raws feito.')
    } catch (err) {
      log(err instanceof Error ? err.message : String(err))
    }
  }
  if (!client.hasLogin && !client.hasFeed) {
    log('Sem ERAI_USER/ERAI_PASS nem ERAI_FEED/ERAI_TOKEN: só o catálogo vai funcionar, sem vídeos.')
  } else {
    log(`Fontes de vídeo: ${[client.hasLogin && 'página de membro (login)', client.hasFeed && 'feed RSS (token)'].filter(Boolean).join(' + ')}`)
  }

  let timer: NodeJS.Timeout | null = null
  if (s.ERAI_CRAWL !== '0') {
    void catalog.crawl(log).catch((err) => log(`índice: ${err instanceof Error ? err.message : err}`))
    // revisita o sitemap de tempos em tempos para pegar animes novos
    timer = setInterval(() => void catalog.crawl(log).catch(() => {}), 12 * 3600_000)
    timer.unref()
  }

  return {
    server,
    url,
    stop: async () => {
      if (timer) clearInterval(timer)
      await catalog.save().catch(() => {})
      await new Promise<void>((r) => server.close(() => r()))
    },
  }
}

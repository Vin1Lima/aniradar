// Add-on da Erai-raws acessível de qualquer lugar (celular, TV, outro PC), por um túnel da Cloudflare.
//   npm run erai:tunnel
// O túnel dá um endereço https://….trycloudflare.com que leva ao add-on deste computador. Quem chega
// por ele só entra com a chave secreta no caminho: https://…/CHAVE/manifest.json.
// O endereço muda a cada vez que o túnel liga; a chave fica a mesma (guardada no .env).
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERAI_PORT, loadSettings, startEraiAddon, type RunningAddon } from './start.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const envFile = path.join(here, '.env')
const cacheDir = path.join(here, '.cache')
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`)

/** Chave secreta: a do .env, ou uma nova que fica guardada lá. */
function ensureKey(): string {
  const current = loadSettings(envFile).ERAI_KEY?.trim()
  if (current) return current
  const key = randomBytes(18).toString('base64url')
  const before = existsSync(envFile) ? readFileSync(envFile, 'utf8') : ''
  appendFileSync(envFile, `${before && !before.endsWith('\n') ? '\n' : ''}\n# chave secreta do túnel (npm run erai:tunnel)\nERAI_KEY=${key}\n`)
  log('Criei uma chave secreta nova e guardei em erai-addon/.env (ERAI_KEY).')
  return key
}

/** Onde está o cloudflared: ERAI_CLOUDFLARED, o PATH, ou onde o winget costuma instalar. */
function findCloudflared(): string | null {
  const custom = process.env.ERAI_CLOUDFLARED
  if (custom && existsSync(custom)) return custom
  const probe = spawnSync('cloudflared', ['--version'], { stdio: 'ignore', shell: false })
  if (probe.status === 0) return 'cloudflared'
  const local = process.env.LOCALAPPDATA ?? ''
  const candidates = [
    path.join(local, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
  ]
  return candidates.find((c) => existsSync(c)) ?? null
}

/** Confere que o add-on que está na porta exige a chave de quem vem de fora (um aberto antes pode não exigir). */
async function addonRequiresKey(key: string): Promise<boolean> {
  const base = `http://127.0.0.1:${ERAI_PORT}`
  const remote = { 'x-forwarded-for': '203.0.113.7' }
  try {
    const withKey = await fetch(`${base}/${key}/manifest.json`, { headers: remote, signal: AbortSignal.timeout(5000) })
    const without = await fetch(`${base}/manifest.json`, { headers: remote, signal: AbortSignal.timeout(5000) })
    return withKey.ok && without.status === 404
  } catch {
    return false
  }
}

const key = ensureKey()
const exe = findCloudflared()
if (!exe) {
  console.error('O cloudflared não está instalado. Instale com:\n  winget install --id Cloudflare.cloudflared\ne rode "npm run erai:tunnel" de novo num terminal novo.')
  process.exit(1)
}

let addon: RunningAddon | null = null
try {
  addon = await startEraiAddon({ settings: { ...loadSettings(envFile), ERAI_KEY: key }, cacheDir, log })
} catch (err) {
  const e = err as NodeJS.ErrnoException
  if (e.code !== 'EADDRINUSE') throw err
  // já tem um add-on aberto ("npm run erai" ou o ViStream de desktop): só serve se exigir a chave
  if (!(await addonRequiresKey(key))) {
    console.error(
      'Já tem um add-on da Erai-raws aberto na porta 7010, mas ele não está exigindo a chave secreta.\n' +
        'Feche-o (Ctrl+C no "npm run erai", ou feche o ViStream) e rode "npm run erai:tunnel" de novo.',
    )
    process.exit(1)
  }
  log('Usando o add-on da Erai-raws que já estava aberto (ele exige a chave).')
}

log('Abrindo o túnel da Cloudflare…')
const child = spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${ERAI_PORT}`], {
  stdio: ['ignore', 'pipe', 'pipe'],
})
let announced = false
const watch = (chunk: Buffer) => {
  const text = chunk.toString()
  if (process.env.ERAI_TUNNEL_DEBUG) process.stderr.write(text)
  const host = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)?.[0]
  if (!host || announced) return
  announced = true
  const manifest = `${host}/${key}/manifest.json`
  mkdirSync(cacheDir, { recursive: true })
  writeFileSync(path.join(cacheDir, 'link-remoto.txt'), `${manifest}\n`)
  console.log('\n────────────────────────────────────────────────────────────')
  console.log(' Add-on da Erai-raws disponível fora deste computador:')
  console.log(`   ${manifest}`)
  console.log(` Stremio (abre e instala): stremio://${manifest.replace(/^https:\/\//, '')}`)
  console.log(' Guardado também em erai-addon/.cache/link-remoto.txt')
  console.log(' Não compartilhe: quem tiver o link usa a sua conta da Erai-raws.')
  console.log(' O endereço muda toda vez que o túnel liga.')
  console.log('────────────────────────────────────────────────────────────\n')
}
child.stdout.on('data', watch)
child.stderr.on('data', watch)
child.on('error', (err) => {
  console.error(`Não consegui abrir o cloudflared: ${err.message}`)
  process.exit(1)
})
child.on('exit', async (code) => {
  log(`O túnel fechou (código ${code}).`)
  await addon?.stop().catch(() => {})
  process.exit(code ?? 0)
})

const stop = () => {
  child.kill()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

// O túnel temporário da Cloudflare, que dá um endereço https para a sala. Usa o cloudflared que vem com o ViStream.
import { spawn as nodeSpawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import path from 'node:path'

const win = path.win32

export function findCloudflared(
  env: Record<string, string | undefined>,
  exists: (file: string) => boolean,
  bundled?: string,
): string | null {
  if (bundled && exists(bundled)) return bundled
  const dirs = (env.PATH ?? env.Path ?? '').split(';').filter(Boolean)
  for (const base of [env['ProgramFiles(x86)'], env.ProgramFiles]) if (base) dirs.push(win.join(base, 'cloudflared'))
  if (env.LOCALAPPDATA) dirs.push(win.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'))
  return dirs.map((d) => win.join(d, 'cloudflared.exe')).find(exists) ?? null
}

export interface Tunnel {
  /** só o nome, sem https:// (é assim que o portal do Discord pede) */
  address: Promise<string>
  close(): void
}

interface Options {
  file: string
  port: number
  /** arquivo vazio: um config.yml da pessoa mandaria o túnel para outro lugar */
  configFile: string
  /** caiu depois de ligado, sem ninguém pedir */
  onExit: () => void
  spawn?: (file: string, args: string[]) => ChildProcess
}

const START_MS = 40_000
const spawnQuiet = (file: string, args: string[]) => nodeSpawn(file, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })

export function openTunnel({ file, port, configFile, onExit, spawn = spawnQuiet }: Options): Tunnel {
  const proc = spawn(file, ['tunnel', '--config', configFile, '--no-autoupdate', '--url', `http://127.0.0.1:${port}`])
  let closed = false
  let ready = false
  const close = () => {
    closed = true
    proc.kill()
  }
  const address = new Promise<string>((resolve, reject) => {
    const fail = () => {
      clearTimeout(timer)
      reject(new Error('Não consegui abrir o túnel da Cloudflare. Confira a internet e tente de novo.'))
    }
    const timer = setTimeout(() => {
      close()
      fail()
    }, START_MS)
    let log = ''
    proc.stderr?.on('data', (chunk: Buffer) => {
      // depois de ligado o log continua: é lido (senão o cloudflared para) e jogado fora
      if (ready) return
      log = (log + chunk.toString()).slice(-20_000)
      const host = /https:\/\/((?!api\.)[a-z0-9-]+\.trycloudflare\.com)/.exec(log)?.[1]
      if (!host || !log.includes('Registered tunnel connection')) return
      ready = true
      clearTimeout(timer)
      resolve(host)
    })
    proc.on('error', fail)
    proc.on('exit', () => {
      if (!ready) fail()
      else if (!closed) onExit()
    })
  })
  // quem encerra antes de ligar não espera o endereço
  address.catch(() => {})
  return { address, close }
}

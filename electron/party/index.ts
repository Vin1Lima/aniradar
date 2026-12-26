// Liga a sala às peças de verdade: programas do PC, pasta temporária e os arquivos da página.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { PartyState } from '../../src/lib/party.ts'
import { Converter } from './converter.ts'
import { probeArgs, workingEncoders } from './encoder.ts'
import type { Encoder } from './encoder.ts'
import config from './page/config.js?raw'
import app from './page/app.js?raw'
import html from './page/index.html?raw'
import room from './page/room.js?raw'
import sync from './page/sync.js?raw'
import { Party } from './party.ts'
import type { Host } from './party.ts'
import { findCloudflared, openTunnel } from './tunnel.ts'

const JS = 'text/javascript; charset=utf-8'
const PAGES = {
  '/': { type: 'text/html; charset=utf-8', body: html },
  '/app.js': { type: JS, body: app },
  '/config.js': { type: JS, body: config },
  '/room.js': { type: JS, body: room },
  '/sync.js': { type: JS, body: sync },
}

const PROBE_MS = 10_000

/** A placa converte mesmo? Existir no mpv não basta: depende da placa e do driver. */
function probe(mpvPath: string, dir: string) {
  return (name: string) =>
    new Promise<boolean>((resolve) => {
      const out = path.join(dir, `prova-${name}.mp4`)
      const proc = spawn(mpvPath, probeArgs(name, out), { stdio: 'ignore', windowsHide: true, timeout: PROBE_MS })
      proc.on('error', () => resolve(false))
      proc.on('exit', (code) => {
        void stat(out)
          .then((s) => code === 0 && s.size > 1000, () => false)
          .then(resolve)
      })
    })
}

interface Options {
  /** pasta temporária, apagada a cada sala */
  dir: string
  host: () => Host
  mpvPath: () => Promise<string | null>
  /** o cloudflared que veio com o ViStream */
  cloudflared: string
  onState: (s: PartyState) => void
}

export function createParty({ dir, host, mpvPath, cloudflared, onState }: Options): Party {
  const tunnelConfig = path.join(dir, 'vazio.yml')
  let encoders: Encoder[] | null = null
  return new Party({
    host,
    mpvPath,
    onState,
    pages: PAGES,
    cloudflared: () => findCloudflared(process.env, existsSync, cloudflared),
    converter: async (mpv) => {
      // sobras de uma sala que não fechou direito
      await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => {})
      await mkdir(dir, { recursive: true })
      await writeFile(tunnelConfig, '')
      encoders ??= await workingEncoders(probe(mpv, dir))
      return new Converter({ dir, encoders })
    },
    tunnel: (file, port, onExit) => openTunnel({ file, port, configFile: tunnelConfig, onExit }),
  })
}

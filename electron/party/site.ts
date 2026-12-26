// A página da atividade no site do ViStream (pasta discord/), a mesma que o app do PC serve na sala.
import { readFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import type { Plugin } from 'vite'

const FILES = ['index.html', 'app.js', 'sync.js', 'room.js']

export function siteConfig(key: string): string {
  // os caminhos são os do portal do Discord: ver PartyToggle.tsx
  return `export const rooms = ${JSON.stringify({ find: '/.proxy/conta/rest/v1/rpc/sala_aberta', key, path: '/.proxy/sala/' })}\n`
}

/** Só no site: nos aplicativos a página vai dentro do processo principal. */
export function discordPage(mode: string): Plugin {
  return {
    name: 'vistream-discord',
    apply: 'build',
    generateBundle() {
      const key = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_PUBLISHABLE_KEY
      if (!key) return
      const dir = new URL('./page/', import.meta.url)
      for (const name of FILES) {
        this.emitFile({ type: 'asset', fileName: `discord/${name}`, source: readFileSync(new URL(name, dir), 'utf8') })
      }
      this.emitFile({ type: 'asset', fileName: 'discord/config.js', source: siteConfig(key) })
    },
  }
}

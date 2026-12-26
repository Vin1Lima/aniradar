/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { cspPlugin } from './csp.ts'
import { discordPage } from './electron/party/site.ts'

// `--mode electron` e `--mode android`: builds dos apps, sem service worker (não serve dentro de app)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    cspPlugin(),
    mode !== 'electron' && mode !== 'android' && discordPage(mode),
    mode !== 'electron' && mode !== 'android' && VitePWA({
      registerType: 'autoUpdate',
      // a página da atividade do Discord não faz parte do site instalado
      workbox: { globIgnores: ['discord/**'], navigateFallbackDenylist: [/\/discord\//] },
      includeAssets: ['icon.svg', 'icon-*.png'],
      manifest: {
        name: 'ViStream',
        short_name: 'ViStream',
        description: 'Animes, filmes e séries num lugar só: acompanhe e assista.',
        lang: 'pt-BR',
        theme_color: '#0e1a24',
        background_color: '#0e1a24',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
}))

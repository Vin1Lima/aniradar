/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { cspPlugin } from './csp.ts'

// `--mode electron` e `--mode android`: builds dos apps, sem service worker (não serve dentro de app)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    cspPlugin(),
    mode !== 'electron' && mode !== 'android' && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'ViStream',
        short_name: 'ViStream',
        description: 'Animes, filmes e séries num lugar só: acompanhe e assista.',
        lang: 'pt-BR',
        theme_color: '#0e1a24',
        background_color: '#0e1a24',
        display: 'standalone',
        start_url: './',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
}))

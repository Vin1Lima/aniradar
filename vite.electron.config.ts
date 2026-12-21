// Gera o processo principal do app de desktop (electron/main.ts → dist-electron/main.mjs).
// As dependências (webtorrent, electron) ficam de fora do pacote: o Electron carrega de node_modules.
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-electron',
    emptyOutDir: true,
    target: 'node22',
    ssr: 'electron/main.ts',
    minify: false,
    rollupOptions: {
      output: { format: 'es', entryFileNames: 'main.mjs' },
    },
  },
})

// Junta o serviço de torrent da TV e as bibliotecas dele num arquivo só, no JavaScript que o Node 4 entende.
import { builtinModules } from 'node:module'
import { transformAsync } from '@babel/core'
import { build } from 'vite'

export async function buildService() {
  const out = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    // aceleradores nativos opcionais (WebSocket) que a TV não tem
    resolve: { alias: { bufferutil: '\0nada', 'utf-8-validate': '\0nada' }, conditions: ['node'], mainFields: ['main'] },
    ssr: { noExternal: true },
    plugins: [
      {
        name: 'sem-nativos',
        enforce: 'pre',
        resolveId: (id) => (id === '\0nada' ? id : null),
        load: (id) => (id === '\0nada' ? 'throw new Error("sem módulo nativo")' : null),
      },
    ],
    build: {
      write: false,
      minify: false,
      target: 'esnext',
      ssr: 'tv/service/main.ts',
      rollupOptions: { external: [...builtinModules, /^node:/], output: { format: 'cjs', codeSplitting: false } },
    },
  })
  const code = (Array.isArray(out) ? out[0] : out).output.map((o) => o.code ?? '').join('\n')
  const { code: old } = await transformAsync(code, {
    babelrc: false,
    configFile: false,
    sourceType: 'script',
    compact: false,
    comments: false,
    presets: [['@babel/preset-env', { targets: { node: '4.4' }, modules: false, forceAllTransforms: true }]],
  })
  return old
}

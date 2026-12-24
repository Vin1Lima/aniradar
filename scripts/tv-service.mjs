// Junta o serviço de torrent da TV e as bibliotecas dele num arquivo só, no JavaScript que o Node 4 entende.
import { builtinModules } from 'node:module'
import { transformAsync } from '@babel/core'
import { build } from 'vite'

/**
 * Se o serviço não conseguir carregar, a TV não conta a ninguém: ele só não responde. Por isso o que ele tem
 * dentro roda protegido, e um erro ao ligar é respondido no mesmo endereço, para o app mostrar em Ajustes.
 */
const wrap = (code) => `var vistreamError = null, vistreamService = {}, vistreamTeller = null;
try { (function (exports) {
${code}
})(vistreamService); } catch (err) { vistreamError = err; }
function vistreamStart() {
  if (!vistreamError) {
    try { return vistreamService.onStart(); } catch (err) { vistreamError = err; }
  }
  if (vistreamTeller) return;
  var text = 'O serviço não ligou (Node ' + process.version + '): ' + String((vistreamError && vistreamError.stack) || vistreamError).slice(0, 400);
  vistreamTeller = require('http').createServer(function (req, res) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ error: text }));
  });
  vistreamTeller.on('error', function () { vistreamTeller = null; });
  vistreamTeller.listen(8787, '127.0.0.1');
}
function vistreamStop() {
  if (vistreamTeller) vistreamTeller.close();
  vistreamTeller = null;
  if (vistreamService.onStop) vistreamService.onStop();
}
exports.onStart = vistreamStart;
exports.onRequest = vistreamStart;
exports.onStop = vistreamStop;
exports.onExit = vistreamStop;
`

export async function buildService(entry = 'tv/service/main.ts') {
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
      ssr: entry,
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
  return wrap(old)
}

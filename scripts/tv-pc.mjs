// O app da TV no navegador do PC, com setas, Enter e Esc: `npm run build:tv` e depois `npm run tv:pc`.
// Serve a pasta dist-tv/ e repassa o torrent ao mesmo serviço que vai para a TV.
// Em http://localhost:8788/?velho o navegador fica sem o que o das TVs de 2017 não tem; em /?2020, o das de 2020.
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'

const PORT = 8788
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' }
const file = (name) => path.join('dist-tv', name)

/** Apaga, antes de o app carregar, o que chegou aos navegadores depois de 2015. */
const OLD = `<script>(function () {
  var gone = [
    [Array.prototype, 'includes flat flatMap at findLast findLastIndex toSorted toReversed toSpliced with'],
    [String.prototype, 'padStart padEnd matchAll replaceAll trimStart trimEnd at isWellFormed'],
    [Object, 'values entries fromEntries getOwnPropertyDescriptors hasOwn groupBy'],
    [Promise, 'allSettled any withResolvers try'], [Promise.prototype, 'finally'],
    [window, 'globalThis queueMicrotask structuredClone AbortController AbortSignal URLSearchParams BroadcastChannel IntersectionObserver ResizeObserver Reflect Proxy WeakRef FinalizationRegistry BigInt TransformStream WritableStream scheduler visualViewport reportError navigation'],
    [Intl, 'RelativeTimeFormat PluralRules ListFormat DisplayNames Locale Segmenter'],
    [Element.prototype, 'append prepend before after replaceWith replaceChildren toggleAttribute getAttributeNames computedStyleMap checkVisibility'],
    [Node.prototype, 'getRootNode isConnected'], [NodeList.prototype, 'forEach entries keys values'],
    [Document.prototype, 'append prepend replaceChildren startViewTransition adoptedStyleSheets'],
    [Event.prototype, 'composedPath'], [KeyboardEvent.prototype, 'key code'],
    [Navigator.prototype, 'locks storage userAgentData connection mediaSession'], [Crypto.prototype, 'randomUUID'],
    [URL, 'canParse parse'], [Performance.prototype, 'timeOrigin'], [Symbol, 'asyncIterator matchAll']
  ], left = [];
  gone.forEach(function (g) { g[1].split(' ').forEach(function (n) { try { delete g[0][n] } catch (e) {} if (n in g[0]) left.push(n) }) });
  if (left.length) console.log('continuam: ' + left.join(', '));
})()</script>`

const YEAR_2020 = '<script>delete HTMLImageElement.prototype.loading; delete window.ResizeObserver; delete Promise.allSettled</script>'

const load = { exports: {} }
new Function('module', 'exports', 'require', fs.readFileSync(file('service.js'), 'utf8'))(load, load.exports, createRequire(import.meta.url))
load.exports.onStart()
// sem pedidos ele se desliga, como na TV; aqui um pedido por minuto o mantém
setInterval(() => load.exports.onRequest(), 60_000)

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (/^\/(status|feed|torrents|stream|subs)\b/.test(url.pathname)) {
      const ask = http.request(
        { host: '127.0.0.1', port: 8787, method: req.method, path: req.url, headers: { ...req.headers, host: '127.0.0.1:8787', origin: 'file://' } },
        (answer) => {
          res.writeHead(answer.statusCode, answer.headers)
          answer.pipe(res)
        },
      )
      ask.on('error', () => res.writeHead(502).end())
      res.on('close', () => ask.destroy())
      return void req.pipe(ask)
    }
    // versão nova de teste: `node scripts/tv.mjs --web dist-tv/update` com outra versão no package.json
    if (url.pathname.startsWith('/update/')) {
      const at = path.join('dist-tv', 'update', path.basename(url.pathname))
      return void (fs.existsSync(at) ? fs.createReadStream(at).pipe(res) : res.writeHead(404).end())
    }
    const name = path.basename(url.pathname) || 'index.html'
    if (!fs.existsSync(file(name))) return void res.writeHead(404).end()
    const older = { '?velho': OLD, '?2020': YEAR_2020 }[url.search]
    if (older && name === 'index.html') {
      res.writeHead(200, { 'content-type': TYPES.html })
      return void res.end(fs.readFileSync(file(name), 'utf8').replace('<head>', `<head>${older}`))
    }
    res.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] ?? 'application/octet-stream' })
    fs.createReadStream(file(name)).pipe(res)
  })
  .listen(PORT, '127.0.0.1', () => console.log(`ViStream da TV em http://localhost:${PORT}`))

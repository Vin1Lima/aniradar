// O app da TV no navegador do PC, com setas, Enter e Esc: `npm run build:tv` e depois `npm run tv:pc`.
// Serve a pasta dist-tv/ e repassa o torrent ao mesmo serviço que vai para a TV.
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'

const PORT = 8788
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' }
const file = (name) => path.join('dist-tv', name)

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
    const name = path.basename(url.pathname) || 'index.html'
    if (!fs.existsSync(file(name))) return void res.writeHead(404).end()
    res.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] ?? 'application/octet-stream' })
    fs.createReadStream(file(name)).pipe(res)
  })
  .listen(PORT, '127.0.0.1', () => console.log(`ViStream da TV em http://localhost:${PORT}`))

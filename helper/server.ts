import http from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { contentType, isAllowed, parseRange } from './http.ts'
import type { Engine } from './types.ts'

export const VERSION = 1
const FEED_MAX = 5 * 1024 * 1024
const TORRENT_MAX = 2 * 1024 * 1024
const FETCH_TIMEOUT = 15_000

export interface ServerOptions {
  engine: Engine
  origins: string[]
  /** tempo sem consultas até parar o torrent sozinho (padrão: 3 minutos) */
  idleMs?: number
  fetchBytes?: (url: string, maxBytes: number, ua?: string, referer?: string) => Promise<Uint8Array>
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** [ua]: como se apresentar ao site (quem resolve um vídeo do Blogger tem de ser "o mesmo" que vai tocá-lo). */
export async function fetchBytes(url: string, maxBytes: number, ua?: string, referer?: string): Promise<Uint8Array> {
  const headers = { ...(ua ? { 'User-Agent': ua } : {}), ...(referer ? { Referer: referer } : {}) }
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT), redirect: 'follow', headers })
  } catch {
    throw new HttpError(502, 'Não consegui abrir esse endereço.')
  }
  if (!res.ok || !res.body) throw new HttpError(502, `O endereço respondeu com erro ${res.status}.`)
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for await (const chunk of res.body) {
      total += chunk.byteLength
      if (total > maxBytes) throw new HttpError(413, 'O arquivo desse endereço é grande demais.')
      chunks.push(chunk)
    }
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(502, 'O endereço demorou demais ou caiu no meio da resposta.')
  }
  return Buffer.concat(chunks)
}

async function readBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    total += (chunk as Buffer).byteLength
    if (total > maxBytes) throw new HttpError(413, 'Arquivo grande demais.')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

function httpUrl(text: unknown): string {
  if (typeof text === 'string') {
    try {
      const u = new URL(text)
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href
    } catch {
      // cai no erro abaixo
    }
  }
  throw new HttpError(400, 'Endereço inválido: use http ou https.')
}

export function createHelperServer(opts: ServerOptions): http.Server {
  const { engine, origins } = opts
  const idleMs = opts.idleMs ?? 180_000
  const download = opts.fetchBytes ?? fetchBytes

  let current: string | null = null
  // respostas de /stream abertas: quando o torrent sai, a leitura dele nunca terminaria sozinha
  // e a conexão ficaria presa no navegador, travando o próximo vídeo
  const openStreams = new Set<ServerResponse>()
  const closeStreams = () => {
    for (const res of openStreams) res.destroy()
    openStreams.clear()
  }
  const removeTorrent = (hash: string) => {
    closeStreams()
    return engine.remove(hash)
  }
  let idleTimer: ReturnType<typeof setTimeout> | null = null

  const stopIdle = () => {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = null
  }
  // cada consulta da página adia a parada automática
  const touch = () => {
    stopIdle()
    if (!current) return
    idleTimer = setTimeout(() => {
      const hash = current
      current = null
      idleTimer = null
      if (hash) void removeTorrent(hash).catch(() => {})
    }, idleMs)
    idleTimer.unref?.()
  }

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  async function addTorrent(req: IncomingMessage): Promise<string> {
    const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    const body = await readBody(req, TORRENT_MAX)
    let input: string | Uint8Array
    if (type === 'application/json') {
      let data: { magnet?: unknown; url?: unknown }
      try {
        data = JSON.parse(body.toString('utf8'))
      } catch {
        throw new HttpError(400, 'JSON inválido.')
      }
      if (typeof data?.magnet === 'string') {
        if (!/^magnet:\?/i.test(data.magnet.trim())) throw new HttpError(400, 'Link magnet inválido.')
        input = data.magnet.trim()
      } else if (data?.url !== undefined) {
        input = await download(httpUrl(data.url), TORRENT_MAX)
      } else {
        throw new HttpError(400, 'Envie um magnet, um endereço de .torrent ou o arquivo .torrent.')
      }
    } else {
      if (body.byteLength === 0) throw new HttpError(400, 'Arquivo .torrent vazio.')
      input = body
    }
    stopIdle()
    current = null
    closeStreams()
    let infoHash: string
    try {
      infoHash = await engine.add(input)
    } catch (err) {
      throw new HttpError(400, `Não consegui abrir esse torrent: ${(err as Error).message}`)
    }
    current = infoHash
    touch()
    return infoHash
  }

  function stream(req: IncomingMessage, res: ServerResponse, hash: string, index: number) {
    const file = engine.open(hash, index)
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    touch()
    const range = parseRange(req.headers.range, file.length)
    const headers: Record<string, string | number> = {
      'Content-Type': contentType(file.name),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    }
    if (range === 'invalid') {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${file.length}` })
      res.end()
      return
    }
    const start = range ? range.start : 0
    const end = range ? range.end : file.length - 1
    headers['Content-Length'] = end - start + 1
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${file.length}`
    res.writeHead(range ? 206 : 200, headers)
    if (req.method === 'HEAD' || file.length === 0) {
      res.end()
      return
    }
    const body = file.createStream({ start, end })
    // enquanto o vídeo está sendo lido, o torrent continua em uso
    body.on('data', touch)
    body.on('error', () => res.destroy())
    openStreams.add(res)
    res.on('close', () => {
      openStreams.delete(res)
      body.destroy()
    })
    body.pipe(res)
  }

  async function route(req: IncomingMessage, res: ServerResponse) {
    const origin = req.headers.origin
    const method = req.method ?? 'GET'
    const port = req.socket.localPort ?? 0

    if (method === 'OPTIONS') {
      // preflight: não muda estado; quem decide é a lista de origens
      const hostOk = isAllowed({ method: 'GET', path: '/status', host: req.headers.host }, { port, origins })
      if (!hostOk || !origin || !origins.includes(origin)) throw new HttpError(403, 'Origem não permitida.')
      res.writeHead(204, {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      })
      res.end()
      return
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (!isAllowed({ method, path: url.pathname, host: req.headers.host, origin }, { port, origins })) {
      throw new HttpError(403, 'Origem não permitida.')
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }

    const parts = url.pathname.split('/').filter(Boolean)
    const isRead = method === 'GET' || method === 'HEAD'

    if (isRead && url.pathname === '/status') {
      return json(res, 200, { ok: true, name: 'aniradar-helper', version: VERSION })
    }

    if (isRead && url.pathname === '/feed') {
      const ua = url.searchParams.get('ua')
      if (ua !== null && !/^[\x20-\x7e]{1,200}$/.test(ua)) throw new HttpError(400, 'Identificação inválida.')
      // de que página o pedido diz que veio: há serviço de vídeo que só responde assim
      const ref = url.searchParams.get('ref')
      const referer = ref === null ? undefined : httpUrl(ref)
      const target = httpUrl(url.searchParams.get('url'))
      const bytes = await (referer
        ? download(target, FEED_MAX, ua ?? undefined, referer)
        : ua
          ? download(target, FEED_MAX, ua)
          : download(target, FEED_MAX))
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(new TextDecoder().decode(bytes))
      return
    }

    if (method === 'POST' && url.pathname === '/torrents') {
      return json(res, 200, { infoHash: await addTorrent(req) })
    }

    if (parts[0] === 'torrents' && parts.length === 2) {
      const hash = parts[1].toLowerCase()
      if (isRead) {
        const info = engine.info(hash)
        if (!info) throw new HttpError(404, 'Torrent não encontrado.')
        touch()
        return json(res, 200, info)
      }
      if (method === 'DELETE') {
        if (current === hash) {
          current = null
          stopIdle()
        }
        await removeTorrent(hash)
        return json(res, 200, { ok: true })
      }
    }

    if (isRead && parts[0] === 'stream' && parts.length === 3 && /^\d+$/.test(parts[2])) {
      return stream(req, res, parts[1].toLowerCase(), Number(parts[2]))
    }

    throw new HttpError(404, 'Rota não encontrada.')
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((err: unknown) => {
      if (res.headersSent) {
        res.destroy()
        return
      }
      const status = err instanceof HttpError ? err.status : 500
      const message = err instanceof HttpError ? err.message : 'Erro interno do ajudante.'
      if (status === 500) console.error(err)
      json(res, status, { error: message })
    })
  })
  server.on('close', () => {
    stopIdle()
    closeStreams()
  })
  return server
}

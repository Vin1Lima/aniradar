// O ajudante de torrent dentro da TV: as mesmas rotas do ajudante do PC (helper/server.ts), mais as
// legendas do MKV. Escrito à parte porque precisa rodar no Node 4 (sem fetch, URL nem for await).
import http from 'http'
import type { IncomingMessage, Server, ServerResponse } from 'http'
import https from 'https'
import { parse as parseUrl, resolve as resolveUrl } from 'url'
import { contentType, parseRange } from '../../helper/http.ts'
import type { OpenStream, TvEngine } from './engine.ts'
import { openMkv } from './mkv.ts'
import type { Mkv } from './mkv.ts'
import { ROOTS } from './roots.ts'

const FEED_MAX = 5 * 1024 * 1024
const TORRENT_MAX = 2 * 1024 * 1024
const FETCH_TIMEOUT = 15000
/**
 * O app instalado não tem endereço de site: conforme a TV, a origem dele é "file://", "null", outra coisa ou nem
 * vem. Um site aberto no navegador da TV sempre se mostra (Origin, ou Referer numa imagem) e é recusado.
 */
function fromSite(req: IncomingMessage, allowed: string[]): boolean {
  const from = (req.headers.origin as string | undefined) || (req.headers.referer as string | undefined) || ''
  return /^https?:/i.test(from) && allowed.indexOf(from) < 0
}

export interface TvServerOptions {
  engine: TvEngine
  /** outras origens que podem mandar (testes no navegador do PC) */
  origins?: string[]
  idleMs?: number
}

class HttpError extends Error {
  status: number
  text: string
  constructor(status: number, text: string) {
    super(text)
    this.status = status
    this.text = text
  }
}

/** Baixa um endereço, seguindo até 5 desvios. */
function download(url: string, max: number, hops = 5, ca?: string[], ua?: string, referer?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const target = parseUrl(url)
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return reject(new HttpError(400, 'Endereço inválido: use http ou https.'))
    }
    const fail = () => reject(new HttpError(502, 'Não consegui abrir esse endereço.'))
    const get = target.protocol === 'https:' ? https.get : http.get
    const req = get(
      { protocol: target.protocol, hostname: target.hostname, port: target.port, path: target.path, headers: referer ? { 'User-Agent': ua || 'ViStream', Referer: referer } : { 'User-Agent': ua || 'ViStream' }, ca } as http.RequestOptions,
      (res) => {
        const status = res.statusCode || 0
        if (status >= 300 && status < 400 && res.headers.location && hops > 0) {
          res.resume()
          return download(resolveUrl(url, res.headers.location), max, hops - 1, undefined, ua, referer).then(resolve, reject)
        }
        if (status !== 200) {
          res.resume()
          return reject(new HttpError(502, `O endereço respondeu com erro ${status}.`))
        }
        collect(res, max).then(resolve, reject)
      },
    )
    const timer = setTimeout(() => {
      req.abort()
      fail()
    }, FETCH_TIMEOUT)
    req.on('error', (err: { code?: string }) => {
      clearTimeout(timer)
      // certificado de uma autoridade mais nova que o Node da TV: confere de novo com as que ele não tem
      if (!ca && /ISSUER|SELF_SIGNED|UNTRUSTED/.test(err.code || '')) return download(url, max, hops, ROOTS, ua, referer).then(resolve, reject)
      fail()
    })
    req.on('close', () => clearTimeout(timer))
  })
}

function collect(from: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    from.on('data', (c: Buffer) => {
      total += c.length
      if (total > max) {
        from.removeAllListeners('data')
        from.resume()
        return reject(new HttpError(413, 'Arquivo grande demais.'))
      }
      chunks.push(c)
    })
    from.on('end', () => resolve(Buffer.concat(chunks)))
    from.on('error', () => reject(new HttpError(502, 'O endereço caiu no meio da resposta.')))
    from.on('aborted', () => reject(new HttpError(502, 'O endereço caiu no meio da resposta.')))
  })
}

export function createTvServer(opts: TvServerOptions): Server {
  const { engine } = opts
  const origins = opts.origins || []
  const idleMs = opts.idleMs || 180000
  let current: string | null = null
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let mkv: { key: string; file: Mkv } | null = null
  // respostas de vídeo abertas: quando o torrent sai, a leitura dele nunca terminaria sozinha
  let open: { res: ServerResponse; body: OpenStream }[] = []

  engine.onPiece(() => {
    if (mkv) mkv.file.advance()
  })

  const closeStreams = () => {
    const list = open
    open = []
    list.forEach((o) => {
      o.body.close()
      o.res.destroy()
    })
  }
  const stopIdle = () => {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = null
  }
  const drop = (hash: string) => {
    if (current === hash) {
      current = null
      stopIdle()
    }
    mkv = null
    closeStreams()
    return engine.remove(hash)
  }
  const touch = () => {
    stopIdle()
    if (!current) return
    idleTimer = setTimeout(() => {
      if (current) void drop(current)
    }, idleMs)
    if (idleTimer.unref) idleTimer.unref()
  }

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  function readInput(req: IncomingMessage): Promise<string | Buffer> {
    const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
    return collect(req, TORRENT_MAX).then((body) => {
      if (type !== 'application/json') {
        if (!body.length) throw new HttpError(400, 'Arquivo .torrent vazio.')
        return body
      }
      let data: { magnet?: unknown; url?: unknown } | null = null
      try {
        data = JSON.parse(body.toString('utf8'))
      } catch (err) {
        throw new HttpError(400, 'JSON inválido.')
      }
      if (data && typeof data.magnet === 'string') {
        const magnet = data.magnet.trim()
        if (!/^magnet:\?/i.test(magnet)) throw new HttpError(400, 'Link magnet inválido.')
        return magnet
      }
      if (data && typeof data.url === 'string') return download(data.url, TORRENT_MAX)
      throw new HttpError(400, 'Envie um magnet, um endereço de .torrent ou o arquivo .torrent.')
    })
  }

  let asked = 0
  function addTorrent(req: IncomingMessage): Promise<string> {
    const my = ++asked
    return readInput(req).then((input) => {
      // demorou a baixar e já pediram outro: este não pode derrubar o novo
      if (my !== asked) throw new HttpError(409, 'Outro vídeo foi aberto.')
      if (current) void drop(current)
      return engine.add(input).then(
        (hash) => {
          current = hash
          touch()
          return hash
        },
        () => {
          throw new HttpError(400, 'Não consegui abrir esse torrent.')
        },
      )
    })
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
      headers['Content-Range'] = `bytes */${file.length}`
      res.writeHead(416, headers)
      res.end()
      return
    }
    const start = range ? range.start : 0
    const end = range ? range.end : file.length - 1
    headers['Content-Length'] = end - start + 1
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${file.length}`
    res.writeHead(range ? 206 : 200, headers)
    if (req.method === 'HEAD' || !file.length) {
      res.end()
      return
    }
    const body = file.createStream({ start, end })
    const entry = { res, body }
    open.push(entry)
    body.stream.on('data', touch)
    const finish = () => {
      open = open.filter((o) => o !== entry)
      body.stream.unpipe(res)
      body.close()
    }
    // o Node antigo só avisa "close" quando a conexão cai antes da hora
    res.on('finish', finish)
    res.on('close', finish)
    body.stream.pipe(res)
  }

  function subtitles(hash: string, index: number): Mkv {
    const file = engine.open(hash, index)
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    const key = `${hash}/${index}`
    if (!mkv || mkv.key !== key) {
      mkv = { key, file: openMkv({ size: file.length, peek: file.peek, fetch: file.fetch }) }
    }
    touch()
    return mkv.file
  }

  function route(req: IncomingMessage, res: ServerResponse): void | Promise<void> {
    const method = req.method || 'GET'
    const origin = req.headers.origin as string | undefined
    const port = req.socket.localPort || 0
    const host = req.headers.host
    const url = parseUrl(req.url || '/', true)
    const path = url.pathname || '/'

    // o endereço tem de ser o da própria TV: um site com nome apontado para ela não passa
    if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || fromSite(req, origins)) {
      throw new HttpError(403, 'Origem não permitida.')
    }
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '600',
      })
      res.end()
      return
    }
    // quem não podia já foi recusado; "file://" escrito aqui não é aceito por todos os navegadores
    if (origin) res.setHeader('Access-Control-Allow-Origin', '*')

    const parts = path.split('/').filter(Boolean)
    const isRead = method === 'GET' || method === 'HEAD'
    const isNumber = (s: string | undefined) => !!s && /^\d+$/.test(s)

    if (isRead && path === '/status') return json(res, 200, { ok: true, name: 'aniradar-helper', version: 1, tv: true })
    if (isRead && path === '/feed') {
      // [ua]: como se apresentar ao site; só letras comuns, senão vale o de sempre
      const ua = /^[\x20-\x7e]{1,200}$/.test(String(url.query.ua || '')) ? String(url.query.ua) : undefined
      // [ref]: de que página o pedido diz que veio; só endereço http
      const referer = /^https?:\/\/[\x21-\x7e]{1,300}$/.test(String(url.query.ref || '')) ? String(url.query.ref) : undefined
      return download(String(url.query.url || ''), FEED_MAX, 5, undefined, ua, referer).then((bytes) => {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(bytes)
      })
    }
    if (method === 'POST' && path === '/torrents') return addTorrent(req).then((infoHash) => json(res, 200, { infoHash }))
    if (parts[0] === 'torrents' && parts.length === 2) {
      const hash = parts[1].toLowerCase()
      if (method === 'DELETE') return drop(hash).then(() => json(res, 200, { ok: true }))
      if (isRead) {
        const info = engine.info(hash)
        if (!info) throw new HttpError(404, 'Torrent não encontrado.')
        touch()
        return json(res, 200, info)
      }
    }
    if (isRead && parts[0] === 'stream' && parts.length === 3 && isNumber(parts[2])) {
      return stream(req, res, parts[1].toLowerCase(), Number(parts[2]))
    }
    if (isRead && parts[0] === 'subs' && isNumber(parts[2])) {
      const file = subtitles(parts[1].toLowerCase(), Number(parts[2]))
      if (parts.length === 3) return json(res, 200, file.info())
      if (parts.length === 4 && isNumber(parts[3])) return json(res, 200, file.cues(Number(parts[3]), Number(url.query.at) || 0))
    }
    throw new HttpError(404, 'Rota não encontrada.')
  }

  const server = http.createServer((req, res) => {
    const fail = (err: unknown) => {
      if (res.headersSent) return res.destroy()
      const known = err as { status?: number; text?: string }
      json(res, known.status || 500, { error: known.text || 'Erro interno do serviço da TV.' })
    }
    try {
      const wait = route(req, res)
      if (wait) wait.then(undefined, fail)
    } catch (err) {
      fail(err)
    }
  })
  // o Node antigo derruba uma conexão parada por 2 minutos: seria o vídeo em pausa
  server.timeout = 0
  server.on('close', () => {
    stopIdle()
    closeStreams()
  })
  return server
}

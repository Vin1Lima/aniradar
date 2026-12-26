// O servidor da sala, em 127.0.0.1; o túnel é quem o põe na internet. Só mostra: nada que chega por aqui
// comanda o player nem escolhe arquivo fora da pasta da conversão.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream'
import type { Door } from './door.ts'

/** Quem está em dia espera até algo mudar, e no máximo isto. */
const HOLD_MS = 15_000
/** Sem pedir nada por este tempo, a pessoa saiu. */
const GONE_MS = 40_000
/** Cada pessoa leva o vídeo inteiro da internet de quem começou. */
export const MAX_VIEWERS = 20

export interface Page {
  type: string
  body: string
}

interface Options {
  door: Door
  pages: Record<string, Page>
  snapshot: () => object
  file: (run: number, name: string) => string | null
}

export interface PartyServer {
  server: Server
  /** avisa quem está esperando */
  changed(): void
  viewers(now: number): number
  close(): void
}

export function createPartyServer({ door, pages, snapshot, file }: Options): PartyServer {
  // não começa do zero: quem ficou de uma sala anterior estaria "em dia" por engano
  let version = Date.now()
  const waiting = new Map<ServerResponse, ReturnType<typeof setTimeout>>()
  const seen = new Map<string, number>()

  const json = (res: ServerResponse, data: object, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  const answer = (res: ServerResponse) => {
    clearTimeout(waiting.get(res))
    waiting.delete(res)
    json(res, { ...snapshot(), v: version, now: Date.now() })
  }
  const notFound = (res: ServerResponse) => json(res, { error: 'Não encontrado.' }, 404)

  const viewers = (now: number) => {
    for (const [id, at] of seen) if (now - at > GONE_MS) seen.delete(id)
    return seen.size
  }

  function state(res: ServerResponse, query: URLSearchParams) {
    const entry = door.ask(query.get('g') ?? '', Date.now())
    if (entry === 'full') return json(res, { error: 'A sala está cheia.' }, 503)
    if (entry === 'refused') return json(res, { refused: true })
    if (entry !== 'in') return json(res, entry)
    const id = query.get('id') ?? ''
    if (!/^[\w-]{6,40}$/.test(id)) return answer(res)
    if (viewers(Date.now()) >= MAX_VIEWERS && !seen.has(id)) return json(res, { error: 'A sala está cheia.' }, 503)
    seen.set(id, Date.now())
    if (query.get('v') !== String(version) || waiting.size >= MAX_VIEWERS * 2) return answer(res)
    waiting.set(res, setTimeout(() => answer(res), HOLD_MS))
    res.on('close', () => {
      clearTimeout(waiting.get(res))
      waiting.delete(res)
    })
  }

  async function video(res: ServerResponse, name: string) {
    const size = await stat(name).then((s) => s.size, () => null)
    if (size === null) return notFound(res)
    // o endereço nunca se repete: quem volta no filme não baixa de novo
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': size, 'Cache-Control': 'private, max-age=3600' })
    pipeline(createReadStream(name), res, () => {})
  }

  const server = createServer((req, res) => {
    if (req.method !== 'GET') return json(res, { error: 'Só leitura.' }, 405)
    const [rawPath, query = ''] = (req.url ?? '/').split('?', 2)
    const pathname = rawPath.replace(/^\/\.proxy(?=\/)/, '')
    if (pathname === '/estado') return state(res, new URLSearchParams(query))
    if (pathname === '/hora') return json(res, { now: Date.now() })
    if (Object.hasOwn(pages, pathname)) {
      const { type, body } = pages[pathname]
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      return res.end(body)
    }
    const [, run, name] = /^\/v\/(\d{1,15})\/([\w.]{1,40})$/.exec(pathname) ?? []
    if (name && !door.isIn(new URLSearchParams(query).get('g') ?? '')) return json(res, { error: 'Falta a permissão de quem começou.' }, 403)
    const found = name ? file(Number(run), name) : null
    if (!found) return notFound(res)
    void video(res, found)
  })

  return {
    server,
    viewers,
    changed() {
      version++
      for (const res of [...waiting.keys()]) answer(res)
    },
    close() {
      for (const timer of waiting.values()) clearTimeout(timer)
      waiting.clear()
      server.close()
      server.closeAllConnections()
    },
  }
}

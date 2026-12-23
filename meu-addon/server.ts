// Add-on do Stremio/ViStream que entrega os vídeos achados no seu site e os torrents da sua lista.
import { timingSafeEqual } from 'node:crypto'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { torrentInfoHash } from '../erai-addon/parse.ts'
import { isRemote } from '../erai-addon/server.ts'
import { readList, type Item, type List } from './list.ts'
import type { Site } from './site.ts'

const RELOAD_MS = 60_000
const TORRENT_MAX = 10 * 1024 * 1024
/** o ViStream espera 15 s: um .torrent que demora fica para a próxima vez, sem segurar os outros */
const ANSWER_MS = 12_000

interface Options {
  /** traz o texto da lista (do arquivo ou do site) */
  load: () => Promise<string>
  /** vale no lugar do nome que está na lista */
  name?: string
  onlyDubbed?: boolean
  /** o leitor das páginas do site */
  site?: Pick<Site, 'find' | 'summary'>
  /** chave secreta do endereço ("/CHAVE/manifest.json"): sem ela, só este computador entra */
  key?: string
  download?: (url: string) => Promise<Uint8Array>
  log?: (m: string) => void
  now?: () => number
}

const manifest = (name: string) => ({
  id: 'local.meu-site',
  version: '1.0.0',
  name,
  description: 'Os vídeos do seu site.',
  resources: ['stream'],
  types: ['movie', 'series', 'anime'],
  idPrefixes: ['tt', 'kitsu', 'mal'],
  catalogs: [],
})

async function downloadTorrent(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`erro ${res.status}`)
  if (Number(res.headers.get('content-length') ?? 0) > TORRENT_MAX) throw new Error('arquivo grande demais para um .torrent')
  return new Uint8Array(await res.arrayBuffer())
}

/** Alguns magnets trazem o código em base32 (32 letras) em vez de hexadecimal (40). */
function base32ToHex(code: string): string {
  let bits = ''
  for (const c of code.toUpperCase()) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')
  return bits.match(/.{4}/g)!.map((b) => parseInt(b, 2).toString(16)).join('')
}

function readMagnet(link: string): { infoHash: string; trackers: string[] } {
  const params = new URLSearchParams(link.slice(link.indexOf('?') + 1))
  const code = params.getAll('xt').map((x) => x.match(/^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i)?.[1]).find(Boolean)
  if (!code) throw new Error('magnet sem o código do torrent')
  return { infoHash: code.length === 40 ? code.toLowerCase() : base32ToHex(code), trackers: params.getAll('tr') }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-private-network': 'true',
    'cache-control': 'no-store',
  })
  res.end(status === 204 ? undefined : JSON.stringify(body))
}

/** Compara a chave sem dar pistas pelo tempo de resposta. */
function sameKey(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function createMyAddon({ load, name: ownName, onlyDubbed, site, key, download = downloadTorrent, log = () => {}, now = Date.now }: Options): Server {
  let list: List = { name: ownName || 'Meu Site', items: [], problems: [], notDubbed: 0 }
  let readAt = -Infinity
  let reading: Promise<void> | null = null
  let lastText = ''
  const hashes = new Map<string, Promise<string>>()

  async function reload() {
    try {
      const text = await load()
      if (text !== lastText) {
        const read = readList(text, { onlyDubbed })
        list = { ...read, name: ownName || read.name }
        lastText = text
        log(`${list.name}: ${list.items.length} torrents na lista.`)
        if (list.notDubbed) log(`  ${list.notDubbed} de fora por não serem dublados.`)
        list.problems.forEach((p) => log(`  Fora da lista. ${p}`))
      }
    } catch (err) {
      log(`Não consegui ler a lista: ${(err as Error).message}${lastText ? ' Continuo com a anterior.' : ''}`)
    }
    readAt = now()
  }

  /** A lista atual; lê de novo quando passou um minuto. */
  async function current(): Promise<List> {
    if (now() - readAt >= RELOAD_MS) await (reading ??= reload().finally(() => (reading = null)))
    return list
  }

  function infoHashOf(link: string): Promise<string> {
    let hash = hashes.get(link)
    if (!hash) {
      hashes.set(link, (hash = download(link).then(torrentInfoHash)))
      hash.catch(() => hashes.delete(link))
    }
    return hash
  }

  async function toStream(item: Pick<Item, 'title' | 'link' | 'file' | 'size' | 'seeds'> & { direct?: boolean }, name: string, waitMs: number) {
    if (item.direct) return { name, title: item.title, url: item.link }
    let source: { infoHash: string; trackers: string[] }
    if (/^magnet:/i.test(item.link)) source = readMagnet(item.link)
    else {
      let timer: NodeJS.Timeout | undefined
      const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('demorou demais')), waitMs)))
      source = { infoHash: await Promise.race([infoHashOf(item.link), late]).finally(() => clearTimeout(timer)), trackers: [] }
    }
    const facts = [item.seeds !== undefined && `👤 ${item.seeds}`, item.size && `💾 ${item.size}`].filter(Boolean).join(' ')
    return {
      name,
      title: facts ? `${item.title}\n${facts}` : item.title,
      infoHash: source.infoHash,
      ...(item.file !== undefined ? { fileIdx: item.file } : {}),
      ...(source.trackers.length ? { sources: source.trackers.map((t) => `tracker:${t}`) } : {}),
    }
  }

  return createServer((req, res) => {
    void (async () => {
      if (req.method === 'OPTIONS') return send(res, 204, null)
      let path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname).replace(/\.json$/, '')
      // para o serviço de hospedagem saber que está de pé (não mostra nada)
      if (path === '/health') return send(res, 200, { ok: true })
      const first = path.split('/')[1]
      if (key && sameKey(first, key)) path = path.slice(first.length + 1) || '/'
      else if (isRemote(req)) return send(res, 404, { error: 'não encontrado' })
      const { name, items } = await current()
      if (path === '/' || path === '/manifest') return send(res, 200, manifest(name))
      if (path === '/site' && site) return send(res, 200, site.summary())
      if (!path.startsWith('/stream/')) return send(res, 404, { error: 'não encontrado: comece por /manifest.json' })
      const id = path.slice('/stream/'.length)
      const askedAt = Date.now()
      const listed = items.filter((i) => i.ids.includes(id))
      let siteFailed = false
      const fromSite = await (site?.find(id) ?? Promise.resolve([])).catch((err: Error) => {
        log(`${id}: ${err.message}.`)
        siteFailed = true
        return []
      })
      // "nenhum vídeo" seria mentira: assim o ViStream avisa que o add-on falhou
      if (siteFailed && listed.length === 0) return send(res, 502, { error: 'não deu para procurar no site agora' })
      const waitMs = Math.max(1_000, ANSWER_MS - (Date.now() - askedAt))
      const streams = await Promise.all(
        [...listed, ...fromSite].map((i) =>
          toStream(i, name, waitMs).catch((err: Error) => {
            log(`${i.title}: não consegui usar o link (${err.message}).`)
            return null
          }),
        ),
      )
      send(res, 200, { streams: streams.filter((s) => s !== null) })
    })().catch(() => (res.headersSent ? res.end() : send(res, 400, { error: 'pedido inválido' })))
  })
}

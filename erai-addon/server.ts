// Servidor no protocolo de add-ons do Stremio: manifest, catálogo, metadados e vídeos.
// Os vídeos são pedidos como no Torrentio: "series/kitsu:ID:EPISÓDIO" ou "movie/kitsu:ID" (ou "mal:ID",
// pelo número do MyAnimeList, para animes que o Kitsu não liga ao MAL);
// os animes do catálogo próprio usam "erai:SLUG" e "erai:SLUG:EPISÓDIO".
import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Catalog } from './catalog.ts'
import { formatSize, type Release } from './parse.ts'

export const ADDON_VERSION = '1.0.0'
const PAGE = 100

/** Trackers públicos para magnets que vieram sem nenhum. */
const DEFAULT_TRACKERS = [
  'http://nyaa.tracker.wf:7777/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.torrent.eu.org:451/announce',
]

export function manifest(opts: { hasSource: boolean }) {
  return {
    id: 'community.erai-raws',
    version: ADDON_VERSION,
    name: 'Erai-raws',
    description:
      'Catálogo completo da Erai-raws e os torrents de cada episódio, achados pelo número do Kitsu (como no Torrentio).' +
      (opts.hasSource ? '' : ' Sem login nem token configurados: só o catálogo funciona.'),
    logo: 'https://www.erai-raws.info/wp-content/uploads/2021/01/cropped-Erai-raws-icon-192x192.png',
    types: ['series', 'movie', 'anime'],
    resources: [
      'catalog',
      { name: 'meta', types: ['series', 'anime'], idPrefixes: ['erai'] },
      { name: 'stream', types: ['series', 'movie', 'anime'], idPrefixes: ['kitsu', 'mal', 'erai'] },
    ],
    idPrefixes: ['kitsu', 'mal', 'erai'],
    catalogs: [
      { type: 'series', id: 'erai-recent', name: 'Erai-raws: atualizados', extra: [{ name: 'skip' }] },
      { type: 'series', id: 'erai-az', name: 'Erai-raws: A–Z', extra: [{ name: 'skip' }] },
      { type: 'series', id: 'erai-search', name: 'Erai-raws', extra: [{ name: 'search', isRequired: true }, { name: 'skip' }] },
    ],
    behaviorHints: { configurable: false },
  }
}

function send(res: ServerResponse, status: number, body: unknown, cacheSeconds = 0): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    // páginas da internet (o ViStream publicado) podem chamar o add-on local
    'access-control-allow-private-network': 'true',
    'cache-control': cacheSeconds ? `public, max-age=${cacheSeconds}` : 'no-store',
  })
  res.end(JSON.stringify(body))
}

/** "search=black%20clover&skip=100" → { search: "black clover", skip: "100" } */
function parseExtra(text: string | undefined): Record<string, string> {
  if (!text) return {}
  return Object.fromEntries(new URLSearchParams(text))
}

const RES_ORDER = ['2160p', '1080p', '720p', '540p', '480p', '360p']

function rankRelease(a: Release, b: Release): number {
  const ra = RES_ORDER.indexOf(a.resolution ?? '')
  const rb = RES_ORDER.indexOf(b.resolution ?? '')
  const res = (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb)
  if (res) return res
  return Date.parse(b.date ?? '') - Date.parse(a.date ?? '') || 0
}

export function toStream(r: Release) {
  const lines = [r.title]
  if (r.episodeEnd != null) lines.push(`📦 Pacote ${r.episode}–${r.episodeEnd}: escolha o arquivo do episódio`)
  const info = [r.size ? `💾 ${formatSize(r.size)}` : '', r.subtitles ? `🔤 ${r.subtitles}` : ''].filter(Boolean).join('  ')
  if (info) lines.push(info)
  const trackers = r.trackers.length ? r.trackers : DEFAULT_TRACKERS
  return {
    name: `Erai-raws\n${r.resolution ?? ''}`.trim(),
    title: lines.join('\n'),
    infoHash: r.infoHash,
    sources: [...trackers.map((t) => `tracker:${t}`), `dht:${r.infoHash}`],
    behaviorHints: { bingeGroup: `erai-raws-${r.resolution ?? 'x'}` },
  }
}

/**
 * Escolhe os lançamentos de um episódio. Primeiro os do episódio avulso; se não houver nenhum,
 * os pacotes que cobrem o episódio (o player deixa escolher o arquivo dentro do pacote).
 */
export function pickReleases(list: Release[], episode: number | null): Release[] {
  const single = list.filter((r) => r.episodeEnd == null)
  if (episode == null) {
    // filme ou especial: o que não tem número, ou um número só; senão tudo o que não é pacote
    const numbers = new Set(single.map((r) => r.episode).filter((n) => n != null))
    const pool = single.filter((r) => r.episode == null || numbers.size <= 1)
    return [...(pool.length ? pool : single.length ? single : list)].sort(rankRelease)
  }
  const exact = single.filter((r) => r.episode === episode)
  if (exact.length) return [...exact].sort(rankRelease)
  const packs = list.filter((r) => r.episodeEnd != null && r.episode != null && r.episode <= episode && episode <= r.episodeEnd)
  return [...packs].sort(rankRelease)
}

async function kitsuEpisodeCount(kitsuId: string): Promise<number | undefined> {
  try {
    const res = await fetch(`https://kitsu.io/api/edge/anime/${kitsuId}`, {
      headers: { accept: 'application/vnd.api+json' },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return undefined
    const a = ((await res.json()) as { data?: { attributes?: { episodeCount?: number | null } } }).data?.attributes
    return a?.episodeCount ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Pedido que veio de fora: pela rede, ou pelo túnel (o cloudflared conecta deste computador, mas
 * repassa os cabeçalhos de quem pediu). Esses só entram com a chave no endereço.
 */
export function isRemote(req: Pick<IncomingMessage, 'headers'> & { socket: { remoteAddress?: string } }): boolean {
  const ip = req.socket.remoteAddress ?? ''
  const loopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'
  const proxied = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-real-ip', 'forwarded'].some((h) => req.headers[h] !== undefined)
  return !loopback || proxied
}

/** Compara a chave sem dar pistas pelo tempo de resposta. */
function sameKey(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function createAddonServer(
  catalog: Catalog,
  opts: { hasSource: () => boolean; log?: (m: string) => void; key?: string },
): Server {
  const log = opts.log ?? (() => {})

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') return send(res, 204, null)
    const url = new URL(req.url ?? '/', 'http://localhost')
    const parts = url.pathname.replace(/\.json$/, '').split('/').filter(Boolean).map(decodeURIComponent)

    // para o serviço de hospedagem saber que está de pé (não mostra nada)
    if (parts.length === 1 && parts[0] === 'health') return send(res, 200, { ok: true })

    // com chave: "/CHAVE/manifest.json". Sem a chave, só quem está neste computador; sem chave
    // configurada, ninguém de fora entra.
    if (opts.key && parts[0] && sameKey(parts[0], opts.key)) parts.shift()
    else if (isRemote(req)) return send(res, 404, { error: 'não encontrado' })

    if (parts.length === 0 || parts[0] === 'manifest') return send(res, 200, manifest({ hasSource: opts.hasSource() }), 3600)

    if (parts[0] === 'status') {
      return send(res, 200, { animes: catalog.size, indexed: catalog.indexed, source: opts.hasSource() })
    }

    // /debug/{slug}: o que o add-on achou na página de um anime (para conferir quando não vem vídeo)
    if (parts[0] === 'debug' && parts[1]) {
      const releases = await catalog.releasesFor(parts[1])
      return send(res, 200, {
        slug: parts[1],
        info: await catalog.getInfo(parts[1]),
        releases: releases.map((r) => ({ title: r.title, episode: r.episode, episodeEnd: r.episodeEnd, resolution: r.resolution })),
      })
    }

    // /catalog/{type}/{id}[/{extra}]
    if (parts[0] === 'catalog' && parts.length >= 3) {
      const extra = { ...parseExtra(parts[3]), ...Object.fromEntries(url.searchParams) }
      const skip = Math.max(0, Number(extra.skip) || 0)
      await catalog.refreshEntries()
      const rows = catalog.list({ search: extra.search, sort: parts[2] === 'erai-recent' ? 'recent' : 'name' })
      const page = rows.slice(skip, skip + PAGE)
      // completa nome e capa dos que o índice ainda não leu (só os desta página)
      await Promise.all(page.filter((r) => !r.info).slice(0, 20).map((r) => catalog.getInfo(r.slug).then((i) => (r.info = i), () => {})))
      const metas = page.map((r) => ({
        id: `erai:${r.slug}`,
        type: 'series',
        name: r.info?.name ?? r.name,
        poster: r.info?.poster,
        posterShape: 'poster',
        description: r.info?.description,
      }))
      return send(res, 200, { metas }, 1800)
    }

    // /meta/{type}/erai:{slug}
    if (parts[0] === 'meta' && parts.length >= 3) {
      const slug = parts[2].startsWith('erai:') ? parts[2].slice(5) : ''
      const info = slug ? await catalog.getInfo(slug) : undefined
      if (!info) return send(res, 404, { meta: null })
      let releases: Release[] = []
      try {
        if (opts.hasSource()) releases = await catalog.releasesFor(slug)
      } catch (err) {
        log(`lançamentos de ${slug}: ${err instanceof Error ? err.message : err}`)
      }
      const prefix = info.kitsuId ? `kitsu:${info.kitsuId}` : `erai:${slug}`
      const episodes = new Map<number, string | undefined>()
      for (const r of releases) {
        if (r.episode == null || r.episodeEnd != null || !Number.isInteger(r.episode)) continue
        const prev = episodes.get(r.episode)
        if (!prev || (r.date && Date.parse(r.date) < Date.parse(prev))) episodes.set(r.episode, r.date)
      }
      if (!episodes.size && info.kitsuId) {
        const count = await kitsuEpisodeCount(info.kitsuId)
        for (let n = 1; n <= (count ?? 0); n++) episodes.set(n, undefined)
      }
      const videos = [...episodes.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([n, date]) => ({
          id: `${prefix}:${n}`,
          title: `Episódio ${n}`,
          season: 1,
          episode: n,
          released: (date && !Number.isNaN(Date.parse(date)) ? new Date(date) : new Date(0)).toISOString(),
        }))
      // sem episódios numerados: é filme/especial, um vídeo só
      if (!videos.length) videos.push({ id: prefix, title: info.name, season: 1, episode: 1, released: new Date(0).toISOString() })
      const links = [
        info.kitsuId && { name: 'Kitsu', category: 'Links', url: `https://kitsu.app/anime/${info.kitsuId}` },
        info.malId && { name: 'MAL', category: 'Links', url: `https://myanimelist.net/anime/${info.malId}` },
        info.anilistId && { name: 'AniList', category: 'Links', url: `https://anilist.co/anime/${info.anilistId}` },
      ].filter(Boolean)
      return send(
        res,
        200,
        {
          meta: {
            id: `erai:${slug}`,
            type: 'series',
            name: info.name,
            poster: info.poster,
            background: info.poster,
            description: info.description,
            links,
            videos,
            behaviorHints: { defaultVideoId: videos.length === 1 ? videos[0].id : undefined },
          },
        },
        900,
      )
    }

    // /stream/{type}/{id}
    if (parts[0] === 'stream' && parts.length >= 3) {
      if (!opts.hasSource()) return send(res, 200, { streams: [] })
      const [prefix, key, ep] = parts[2].split(':')
      const episode = ep != null && ep !== '' ? Number(ep) : null
      let slugs: string[] = []
      if (prefix === 'kitsu' && /^\d+$/.test(key ?? '')) slugs = await catalog.slugsForKitsu(key)
      else if (prefix === 'mal' && /^\d+$/.test(key ?? '')) slugs = catalog.slugsForMal(key)
      else if (prefix === 'erai' && key) slugs = [key]
      if (!slugs.length) return send(res, 200, { streams: [] }, 600)
      const all: Release[] = []
      for (const slug of slugs) {
        try {
          all.push(...(await catalog.releasesFor(slug)))
        } catch (err) {
          log(`lançamentos de ${slug}: ${err instanceof Error ? err.message : err}`)
        }
      }
      const streams = pickReleases(all, Number.isFinite(episode) ? episode : null).map(toStream)
      log(`stream ${parts[2]} → ${slugs.join(', ')}: ${streams.length} vídeo(s)`)
      return send(res, 200, { streams }, streams.length ? 900 : 120)
    }

    return send(res, 404, { error: 'não encontrado: comece por /manifest.json' })
  }

  return createServer((req, res) => {
    handle(req, res).catch((err) => {
      log(`erro em ${req.url}: ${err instanceof Error ? err.message : err}`)
      if (!res.headersSent) send(res, 500, { error: err instanceof Error ? err.message : String(err) })
    })
  })
}

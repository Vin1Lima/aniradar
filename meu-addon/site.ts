// Percorre o seu site inteiro a partir do endereço da página inicial, guarda os vídeos que achar e
// responde quais são do episódio pedido.
import { readFile, writeFile } from 'node:fs/promises'
import { decodeEntities } from '../erai-addon/parse.ts'
import { matches, type Wanted } from './names.ts'
import { parsePage, readText, sameSite, toVideo, type Video } from './page.ts'

const AT_ONCE = 4
/** pausa entre páginas, para não pesar no site */
const PAUSE_MS = 100
const PAGE_MAX = 5 * 1024 * 1024
const REREAD_MS = 6 * 60 * 60 * 1000
/** links de vídeo podem vencer: na hora de assistir, a página é lida de novo se a leitura é mais velha que isto */
const FRESH_MS = 10 * 60 * 1000
const FRESH_PAGES = 6
/** o ViStream desiste em 15 s: se a releitura demora, vão os links já guardados */
const FRESH_WAIT_MS = 4_000
/** o site não abriu: tenta de novo logo, em vez de esperar seis horas */
const RETRY_MIN = [1, 2, 5, 15]

export interface Fetched {
  /** endereço final, depois dos redirecionamentos */
  url: string
  body: string
}
/** traz uma página; null se o endereço não é de uma página de texto */
export type FetchPage = (url: string, timeoutMs?: number) => Promise<Fetched | null>

export interface SiteOptions {
  url: string
  lookup: (id: string) => Promise<Wanted | null>
  onlyDubbed?: boolean
  /** o site só tem dublados: vale também o que não diz nada */
  allDubbed?: boolean
  maxPages?: number
  /** arquivo onde guardar o que achou, para já abrir pronto da próxima vez */
  cacheFile?: string
  fetchPage?: FetchPage
  pauseMs?: number
  log?: (m: string) => void
  now?: () => number
}

export interface SiteItem {
  title: string
  link: string
  direct: boolean
}

export type Site = ReturnType<typeof createSite>

/** a página não existe mais */
const GONE = /erro 4(?:04|10)/
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** O texto da página, parando de baixar se ela passa do limite (um vídeo servido como página). */
async function readBody(res: Response): Promise<string | null> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body ?? []) {
    // sair do laço cancela o resto do download
    if ((size += chunk.length) > PAGE_MAX) return null
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  const said = res.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i) ?? bytes.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)
  try {
    return new TextDecoder(said?.[1] ?? 'utf-8').decode(bytes)
  } catch {
    return bytes.toString('utf8')
  }
}

/** Com `timeoutMs`, alguém está esperando para assistir: não insiste com um site ocupado. */
export const fetchPage: FetchPage = async (url, timeoutMs) => {
  const get = () =>
    fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; site-addon/1.0)', accept: 'text/html,application/xml;q=0.9' }, signal: AbortSignal.timeout(timeoutMs ?? 20_000) })
  let res = await get()
  if (timeoutMs === undefined && (res.status === 429 || res.status === 503)) {
    await res.body?.cancel()
    await wait(Math.min(60, Number(res.headers.get('retry-after')) || 5) * 1000)
    res = await get()
  }
  if (!res.ok) {
    await res.body?.cancel()
    throw new Error(`erro ${res.status}`)
  }
  if (!/html|xml|text\/plain/i.test(res.headers.get('content-type') ?? 'text/html') || Number(res.headers.get('content-length') ?? 0) > PAGE_MAX || /attachment/i.test(res.headers.get('content-disposition') ?? '')) {
    await res.body?.cancel()
    return null
  }
  const body = await readBody(res)
  return body === null ? null : { url: res.url || url, body }
}

const SKIP_FILE = /\.(?:jpe?g|png|gif|webp|avif|svg|ico|css|js|json|woff2?|ttf|zip|rar|7z|pdf|srt|vtt|ass|mp3|mp4|m3u8|ts|mkv|webm|avi|torrent|exe|apk)$/i
const SKIP_PATH = /\/(?:wp-(?:admin|login|json|content|includes)|xmlrpc|feed|logout|log-?in|sair|entrar|cadastro|register|carrinho|cart|checkout)(?:[/.]|$)/i
const SKIP_PARAM = /^(?:utm_.*|fbclid|gclid|replytocom|share|ref)$/i

const bareHost = (url: URL) => url.host.replace(/^www\./i, '').toLowerCase()

/** O endereço sem o que não muda a página; null se não é uma página do site. */
export function pageAddress(link: string, root: URL): string | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || bareHost(url) !== bareHost(root)) return null
  if (SKIP_FILE.test(url.pathname) || SKIP_PATH.test(url.pathname)) return null
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (SKIP_PARAM.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  // "www." ou não, http ou https: é a mesma página
  url.host = root.host
  url.protocol = root.protocol
  return url.href
}

const ownFrame = (link: string, root: URL) => sameSite(new URL(link), root)

export function createSite(options: SiteOptions) {
  const { lookup, onlyDubbed, allDubbed, maxPages = 5000, cacheFile, pauseMs = PAUSE_MS, log = () => {}, now = Date.now } = options
  const load = options.fetchPage ?? fetchPage
  const root = new URL(options.url)
  /** por página: os vídeos dela e quando foi lida */
  let pages = new Map<string, { at: number; videos: Video[] }>()
  let state = { reading: false, read: 0, failed: 0, waiting: 0 }
  let outside = new Map<string, number>()
  /** já leu o site inteiro alguma vez */
  let ready = false

  const isDubbed = (v: Video) => v.dubbed ?? !!allDubbed
  const kept = (v: Video) => !onlyDubbed || isDubbed(v)
  const all = () => [...pages.values()].flatMap((p) => p.videos)

  /** Os vídeos de uma página já baixada, abrindo também os players do próprio site. */
  async function videosOf(page: Fetched, timeoutMs?: number, foreign?: (host: string) => void): Promise<{ videos: Video[]; links: string[]; broken: boolean }> {
    const top = parsePage(page.body, page.url)
    const media = [...top.media]
    const seen = new Set([page.url])
    /** um player do site falhou: os vídeos dele estão faltando */
    let broken = false
    const failed = (err: Error) => {
      if (!GONE.test(err.message)) broken = true
      return null
    }
    let frames = top.frames
    for (let depth = 0; depth < 2 && frames.length; depth++) {
      const next: typeof frames = []
      const own = frames.filter((frame) => {
        if (seen.has(frame.url)) return false
        seen.add(frame.url)
        const host = new URL(frame.url).hostname
        if (ownFrame(frame.url, root)) return true
        foreign?.(host)
        return false
      })
      const loaded = await Promise.all(own.map(async (frame) => ({ frame, inner: await load(frame.url, timeoutMs).catch(failed) })))
      for (const { frame, inner } of loaded) {
        if (!inner || !ownFrame(inner.url, root)) continue
        const parsed = parsePage(inner.body, inner.url)
        // quem sabe o nome e o episódio é a página de fora; a do player vem depois
        const outer = <T extends { heading: string; texts: string[]; dubTexts: string[] }>(x: T): T => ({
          ...x,
          heading: frame.heading,
          texts: [...frame.texts, ...x.texts],
          dubTexts: [...frame.dubTexts, ...x.dubTexts],
        })
        media.push(...parsed.media.map(outer))
        next.push(...parsed.frames.map(outer))
      }
      frames = next
    }
    const byLink = new Map(media.map((m) => [m.link, m] as const).reverse())
    return { videos: [...byLink.values()].reverse().map((m) => toVideo(m, page.url, top.portuguese)), links: top.links, broken }
  }

  /** Endereços que o próprio site lista para os buscadores (sitemap.xml). */
  async function fromSitemaps(base: URL): Promise<string[]> {
    const robots = await load(new URL('/robots.txt', base).href).catch(() => null)
    const listed = [...(robots?.body ?? '').matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1])
    const queue = listed.length ? listed : ['/sitemap.xml', '/wp-sitemap.xml'].map((p) => new URL(p, base).href)
    const seen = new Set<string>()
    const found: string[] = []
    while (queue.length && seen.size < 200 && found.length < maxPages) {
      const url = queue.shift()!
      if (seen.has(url) || !URL.canParse(url) || !ownFrame(url, root)) continue
      seen.add(url)
      const xml = (await load(url).catch(() => null))?.body ?? ''
      const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => decodeEntities(m[1]))
      if (/<sitemapindex/i.test(xml)) queue.push(...locs)
      else found.push(...locs)
    }
    return found
  }

  /** Lê o site inteiro; false se ele não abriu. */
  async function crawl(): Promise<boolean> {
    if (state.reading) return true
    state = { reading: true, read: 0, failed: 0, waiting: 0 }
    outside = new Map()
    const fresh: typeof pages = new Map()
    const before = pages
    // na primeira vez, o que já foi lido vale na hora; nas outras, troca tudo no fim
    if (pages.size === 0) pages = fresh
    try {
      let first: Fetched | null
      try {
        first = await load(root.href)
      } catch (err) {
        const why = (err as Error).message
        log(`Não consegui abrir ${root.href}: ${/erro 40[13]/.test(why) ? `o site recusou a leitura automática (${why}).` : why}`)
        return false
      }
      if (!first || !ownFrame(first.url, root)) {
        log(first ? `${root.href} leva para outro site (${first.url}): coloque esse endereço em "linkDoSite".` : `${root.href} não é uma página.`)
        return false
      }
      // o site pode levar a um subdomínio dele: é lá que estão as páginas
      const base = new URL(first.url)
      const start = pageAddress(first.url, base) ?? first.url
      // filtros e ordenações ("?genero=…&ano=…") se combinam sem fim: só depois das páginas de verdade
      const queue = [start]
      const filters: string[] = []
      const known = new Set(queue)
      const enqueue = (links: string[]) => {
        for (const link of links) {
          const page = pageAddress(link, base)
          if (!page || known.has(page) || known.size >= maxPages * 20) continue
          known.add(page)
          ;(new URL(page).search ? filters : queue).push(page)
        }
      }
      enqueue(await fromSitemaps(base))
      log(`Lendo ${root.href}…`)

      const done = new Set<string>()
      let failed: string[] = []
      const readOne = async (address: string) => {
        try {
          const page = address === start ? first : await load(address)
          if (!page || !ownFrame(page.url, root)) return void done.add(address)
          const { videos, links, broken } = await videosOf(page, undefined, (host) => outside.set(host, (outside.get(host) ?? 0) + 1))
          if (broken) failed.push(address)
          else done.add(address)
          // com um player fora do ar, a leitura anterior é mais completa
          if (videos.length && !(broken && before.has(address))) fresh.set(address, { at: now(), videos })
          enqueue(links)
        } catch (err) {
          // a página saiu do ar de vez
          if (GONE.test((err as Error).message)) done.add(address)
          else failed.push(address)
        } finally {
          state.waiting = queue.length + filters.length
          if (++state.read % 200 === 0) log(`  ${state.read} páginas lidas, ${state.waiting} na fila…`)
        }
      }
      let taken = 0
      const readAll = async () => {
        const worker = async () => {
          while (taken < maxPages) {
            const address = queue.shift() ?? filters.shift()
            if (!address) {
              // outra leitura em andamento ainda pode trazer links
              if (!busy) return
              await wait(20)
              continue
            }
            taken++
            busy++
            await readOne(address)
            busy--
            await wait(pauseMs)
          }
        }
        let busy = 0
        await Promise.all(Array.from({ length: AT_ONCE }, worker))
      }
      await readAll()
      // uma falha passageira numa página de lista esconderia tudo o que ela aponta
      if (failed.length) {
        queue.unshift(...failed)
        taken -= failed.length
        failed = []
        await readAll()
      }
      state.failed = failed.length
      const cut = queue.length + filters.length > 0
      // o que a leitura anterior tinha e esta não alcançou continua valendo
      if (failed.length || cut) for (const [address, page] of before) if (!done.has(address) && !fresh.has(address)) fresh.set(address, page)
      pages = fresh
      ready = true
      report(cut)
      if (cacheFile) await writeFile(cacheFile, JSON.stringify({ link: root.href, pages: [...pages] })).catch(() => {})
      return true
    } finally {
      state.reading = false
    }
  }

  function report(cut: boolean) {
    const videos = all()
    const good = videos.filter(kept)
    log(`Site lido: ${state.read} páginas, ${good.length} vídeos${onlyDubbed ? ' dublados' : ''}${state.failed ? `, ${state.failed} páginas com erro` : ''}.`)
    if (cut) log(`  Parei em ${maxPages} páginas. Para ler mais, aumente "maximoDePaginas" em meu-addon/config.json.`)
    const silent = videos.filter((v) => v.dubbed === null).length
    if (onlyDubbed && !allDubbed && silent) log(`  ${silent} vídeos ficaram de fora porque o site não diz se são dublados. Se todos forem, ponha "tudoDublado": true.`)
    const subbed = videos.filter((v) => v.dubbed === false).length
    if (onlyDubbed && subbed) log(`  ${subbed} legendados ficaram de fora.`)
    if (outside.size) {
      const hosts = [...outside].sort((a, b) => b[1] - a[1]).slice(0, 3)
      log(`  Players de outros sites, que o add-on não abre: ${hosts.map(([h, n]) => `${h} (${n})`).join(', ')}.`)
    }
    if (!videos.length && !outside.size) log('  Nenhum vídeo ou torrent nas páginas. Se o site monta tudo com JavaScript, o add-on não enxerga o conteúdo.')
  }

  async function restore(): Promise<void> {
    if (!cacheFile) return
    try {
      const saved = JSON.parse(await readFile(cacheFile, 'utf8')) as { link: string; pages: [string, { at: number; videos: Video[] }][] }
      if (saved.link === root.href && Array.isArray(saved.pages) && saved.pages.every(([, p]) => p.videos.length > 0)) {
        pages = new Map(saved.pages)
        ready = true
      }
    } catch {
      // primeira vez, ou arquivo estragado: lê o site de novo
    }
  }

  function pick(videos: Video[], wanted: Wanted): Video[] {
    let good = videos.filter(kept).map((v) => ({ v, how: matches(v, wanted) })).filter((g) => g.how)
    // "Shaman King (2021)" no site: para o de 2021, a página sem ano é a do antigo
    if (wanted.targets.every((t) => t.season === 1) && good.some((g) => g.v.year)) good = good.filter((g) => g.v.year)
    const exact = good.filter((g) => g.how === 'exact')
    return (exact.length ? exact : good.filter((g) => g.how === 'pack')).map((g) => g.v)
  }

  async function find(id: string): Promise<SiteItem[]> {
    const wanted = await lookup(id).catch((err: Error) => {
      throw new Error(`não consegui descobrir o nome para procurar no site (${err.message})`)
    })
    if (!wanted) return []
    const found = pick(all(), wanted)
    // "nenhum vídeo" ficaria guardado por minutos no ViStream; um erro, não
    if (!found.length && !ready) throw new Error(state.reading ? 'ainda estou lendo o site, tente de novo daqui a pouco' : 'o site ainda não abriu')
    const readAt = new Map([...pages.values()].map((p) => [p.videos[0].page, p.at]))
    const old = [...new Set(found.map((v) => v.page))].filter((p) => now() - (readAt.get(p) ?? 0) > FRESH_MS)
    const reread = new Map<string, Video[]>()
    const rereading = Promise.all(
      old.slice(0, FRESH_PAGES).map(async (address) => {
        const page = await load(address, FRESH_WAIT_MS).catch(() => null)
        const again = page && (await videosOf(page, FRESH_WAIT_MS))
        if (again && !again.broken) reread.set(address, again.videos)
      }),
    )
    if (old.length) await Promise.race([rereading, wait(FRESH_WAIT_MS)])
    const current = reread.size ? [...found.filter((v) => !reread.has(v.page)), ...pick([...reread.values()].flat(), wanted)] : found
    return [...new Map(current.map((v) => [v.link, v])).values()].map((v) => {
      // é pela palavra "Dublado" que o ViStream reconhece e põe na frente
      const title = isDubbed(v) && !/\bdublado\b/i.test(v.title) ? `${v.title} Dublado` : v.title
      const code = wanted.code || (wanted.movie && wanted.year ? `(${wanted.year})` : '')
      const lines = [title]
      if (matches(v, wanted) === 'pack') lines.push('📦 Pacote: escolha o arquivo do episódio')
      // o ViStream confere o nome do catálogo, que no site pode estar em português
      lines.push(`${wanted.title} ${code}`.trim())
      return { title: lines.join('\n'), link: v.link, direct: v.kind === 'video' }
    })
  }

  /** O que foi achado, por nome: para conferir em /site.json. */
  function summary() {
    const shows = new Map<string, Set<string>>()
    for (const v of all().filter(kept)) {
      const name = readText(v.title).name || v.title
      const season = v.season === null ? '' : `T${v.season}`
      const code = v.episode === null ? season || 'filme ou pacote' : `${season}E${v.episode}${v.end ? `-${v.end}` : ''}`
      shows.set(name, (shows.get(name) ?? new Set()).add(code))
    }
    return {
      site: root.href,
      lendo: state.reading,
      paginasLidas: state.read,
      paginasNaFila: state.waiting,
      videos: all().filter(kept).length,
      titulos: Object.fromEntries([...shows].sort(([a], [b]) => a.localeCompare(b)).map(([n, codes]) => [n, [...codes]])),
    }
  }

  return {
    crawl,
    restore,
    find,
    summary,
    /** Lê agora e de novo a cada seis horas. */
    async start() {
      await restore()
      let failures = 0
      const run = async () => {
        const ok = await crawl().catch((err: Error) => (log(`Erro ao ler o site: ${err.message}`), false))
        failures = ok ? 0 : failures + 1
        const minutes = RETRY_MIN[Math.min(failures, RETRY_MIN.length) - 1]
        if (!ok) log(`  Tento de novo em ${minutes} min.`)
        setTimeout(() => void run(), ok ? REREAD_MS : minutes * 60_000).unref()
      }
      void run()
    },
  }
}

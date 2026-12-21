// Conversa com o site da Erai-raws: páginas públicas, login de membro (cookies do WordPress)
// e feeds RSS com o token da conta. Uma fila limita os pedidos para não sobrecarregar o site.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  BASE,
  findFeedLink,
  isLoggedOutPage,
  parseEpisode,
  parseFeed,
  parsePageReleases,
  parseResolution,
  parseTorrentLinks,
  torrentInfoHash,
  type Release,
} from './parse.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36'
const TIMEOUT_MS = 30_000

export interface ClientOptions {
  user?: string
  pass?: string
  /** parâmetros do feed RSS da conta (token, res, subs…), tirados do link que o site dá */
  feedQuery?: URLSearchParams
  /** pedidos ao mesmo tempo */
  concurrency?: number
  /** espera mínima entre o começo de dois pedidos (ms) */
  gapMs?: number
  /** pasta onde guardar a página logada quando não der para achar nenhum lançamento nela */
  debugDir?: string
  log?: (msg: string) => void
}

/** Aceita só o token ou o link inteiro do feed copiado do site. */
export function feedQueryFrom(text: string | undefined): URLSearchParams | undefined {
  const t = text?.trim()
  if (!t) return undefined
  if (/^https?:\/\//i.test(t)) {
    const q = new URL(t).searchParams
    return q.get('token') ? q : undefined
  }
  return new URLSearchParams({ token: t })
}

export class EraiClient {
  private cookies = new Map<string, string>()
  private loggedIn = false
  private loginPromise: Promise<void> | null = null
  private active = 0
  private lastStart = 0
  private waiting: (() => void)[] = []
  /** null = ainda não sei; false = o site não tem feed por anime, usa o feed geral */
  private perAnimeFeed: boolean | null = null
  private readonly opts: ClientOptions

  constructor(opts: ClientOptions = {}) {
    this.opts = opts
  }

  get hasLogin(): boolean {
    return !!(this.opts.user && this.opts.pass)
  }

  get hasFeed(): boolean {
    return !!this.opts.feedQuery
  }

  private async slot<T>(fn: () => Promise<T>, low = false): Promise<T> {
    const max = this.opts.concurrency ?? 3
    // pedidos de quem está assistindo passam na frente da leitura do catálogo em segundo plano
    while (this.active >= max) {
      await new Promise<void>((r) => (low ? this.waiting.push(r) : this.waiting.unshift(r)))
    }
    this.active++
    const wait = this.lastStart + (this.opts.gapMs ?? 300) - Date.now()
    this.lastStart = Math.max(Date.now(), this.lastStart + (this.opts.gapMs ?? 300))
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    try {
      return await fn()
    } finally {
      this.active--
      this.waiting.shift()?.()
    }
  }

  private cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
  }

  private keepCookies(res: Response): void {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';')
      const eq = pair.indexOf('=')
      if (eq <= 0) continue
      const name = pair.slice(0, eq).trim()
      const value = pair.slice(eq + 1).trim()
      if (!value || value === 'deleted' || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
  }

  private async request(url: string, init: RequestInit & { withCookies?: boolean; low?: boolean } = {}): Promise<Response> {
    return this.slot(async () => {
      const headers = new Headers(init.headers)
      headers.set('user-agent', UA)
      if (init.withCookies && this.cookies.size) headers.set('cookie', this.cookieHeader())
      const res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (init.withCookies) this.keepCookies(res)
      return res
    }, init.low)
  }

  async text(url: string, withCookies = false, low = false): Promise<string> {
    const res = await this.request(url, { withCookies, low })
    if (!res.ok) throw new Error(`Erai-raws respondeu ${res.status} em ${url}`)
    return res.text()
  }

  async login(): Promise<void> {
    if (!this.hasLogin) throw new Error('Sem usuário e senha da Erai-raws (ERAI_USER e ERAI_PASS).')
    this.loginPromise ??= (async () => {
      const page = `${BASE}/account-login/`
      // abre a página antes: o WordPress manda o cookie de teste que o login exige
      await this.request(page, { withCookies: true })
      this.cookies.set('wordpress_test_cookie', 'WP%20Cookie%20check')
      const body = new URLSearchParams({
        log: this.opts.user!,
        pwd: this.opts.pass!,
        website_homepage: '',
        rememberme: 'forever',
        'wp-submit': 'Log In',
        redirect_to: `${BASE}/`,
        testcookie: '1',
      })
      const res = await this.request(page, {
        method: 'POST',
        body,
        redirect: 'manual',
        withCookies: true,
        headers: { 'content-type': 'application/x-www-form-urlencoded', referer: page, origin: BASE },
      })
      const ok = [...this.cookies.keys()].some((k) => k.startsWith('wordpress_logged_in'))
      if (!ok) {
        const html = res.status === 200 ? await res.text() : ''
        const why = html.match(/id=["']?login_error[^>]*>([\s\S]*?)<\/div>/i)?.[1]?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        throw new Error(`Login na Erai-raws falhou${why ? `: ${why}` : ` (resposta ${res.status})`}.`)
      }
      this.loggedIn = true
    })().finally(() => {
      this.loginPromise = null
    })
    return this.loginPromise
  }

  /** Página do anime como membro: devolve os magnets da tabela de lançamentos. */
  async pageReleases(slug: string): Promise<Release[]> {
    if (!this.hasLogin) return []
    const url = `${BASE}/anime-list/${slug}/`
    if (!this.loggedIn) await this.login()
    let html = await this.text(url, true)
    if (isLoggedOutPage(html)) {
      // sessão caiu: entra de novo uma vez
      this.loggedIn = false
      this.cookies.clear()
      await this.login()
      html = await this.text(url, true)
      if (isLoggedOutPage(html)) throw new Error('A Erai-raws não mostrou os lançamentos mesmo depois do login.')
    }
    if (!this.opts.feedQuery) {
      // a página logada pode trazer o link do feed RSS da conta: com ele, o feed vira mais uma fonte
      const link = findFeedLink(html)
      const q = link ? feedQueryFrom(link) : undefined
      if (q) {
        this.opts.feedQuery = q
        this.opts.log?.('Achei o feed RSS da conta na página: ele também vai ser usado como fonte.')
      }
    }
    const releases = parsePageReleases(html)
    const have = new Set(releases.map((r) => r.title))
    for (const t of parseTorrentLinks(html)) {
      if (have.has(t.title)) continue
      const rel = await this.torrentRelease(t.title, t.url, true)
      if (rel && !releases.some((r) => r.infoHash === rel.infoHash)) releases.push(rel)
    }
    if (!releases.length && this.opts.debugDir) {
      const file = path.join(this.opts.debugDir, `pagina-${slug}.html`)
      await mkdir(this.opts.debugDir, { recursive: true })
      await writeFile(file, html)
      this.opts.log?.(`Nenhum lançamento na página de ${slug}; guardei a página em ${file} para conferir.`)
    }
    return releases
  }

  /** Baixa o .torrent e calcula o hash. */
  private async torrentRelease(title: string, url: string, withCookies: boolean): Promise<Release | null> {
    try {
      const r = await this.request(url, { withCookies })
      if (!r.ok) return null
      const infoHash = torrentInfoHash(new Uint8Array(await r.arrayBuffer()))
      const rel: Release = { title, infoHash, trackers: [], ...parseEpisode(title) }
      const resolution = parseResolution(title)
      if (resolution) rel.resolution = resolution
      return rel
    } catch {
      // .torrent quebrado ou fora do ar
      return null
    }
  }

  private feedUrl(slug: string | null): string {
    const q = this.opts.feedQuery!.toString()
    return slug ? `${BASE}/anime-list/${slug}/feed/?${q}` : `${BASE}/feed/?${q}`
  }

  private async feedReleases(url: string): Promise<{ status: number; releases: Release[] }> {
    const res = await this.request(url)
    const xml = await res.text()
    if (!res.ok || !/<rss|<feed|<channel/i.test(xml)) return { status: res.ok ? 404 : res.status, releases: [] }
    const { releases, torrentOnly } = parseFeed(xml)
    for (const t of torrentOnly) {
      const rel = await this.torrentRelease(t.title, t.url, false)
      if (!rel) continue
      if (t.size) rel.size = t.size
      if (t.date) rel.date = t.date
      releases.push(rel)
    }
    return { status: res.status, releases }
  }

  /**
   * Lançamentos pelo feed RSS da conta. Tenta o feed do anime (/anime-list/SLUG/feed/); se o site
   * não tiver feed por anime, usa o feed geral e o chamador filtra pelo nome.
   */
  async feed(slug: string): Promise<{ releases: Release[]; general: boolean }> {
    if (!this.opts.feedQuery) return { releases: [], general: false }
    if (this.perAnimeFeed !== false) {
      const r = await this.feedReleases(this.feedUrl(slug))
      if (r.status === 200) {
        this.perAnimeFeed = true
        return { releases: r.releases, general: false }
      }
      if (r.status === 401 || r.status === 403) {
        throw new Error('O token do feed da Erai-raws foi recusado (confira ERAI_FEED/ERAI_TOKEN).')
      }
      if (this.perAnimeFeed === null) this.perAnimeFeed = false
    }
    const g = await this.feedReleases(this.feedUrl(null))
    if (g.status === 401 || g.status === 403) {
      throw new Error('O token do feed da Erai-raws foi recusado (confira ERAI_FEED/ERAI_TOKEN).')
    }
    return { releases: g.releases, general: true }
  }
}

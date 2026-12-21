// O catálogo inteiro da Erai-raws: a lista de animes vem do sitemap e, aos poucos, cada página é
// lida (nome, capa, sinopse, número no Kitsu). Tudo fica guardado em .cache/ para não repetir.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { EraiClient } from './client.ts'
import {
  BASE,
  nameFromSlug,
  normalizeName,
  parseAnimePage,
  parseSitemap,
  releaseShowName,
  type AnimeEntry,
  type AnimeInfo,
  type Release,
} from './parse.ts'

const SITEMAP_TTL = 12 * 3600_000
const RELEASES_TTL = 20 * 60_000
const KITSU = 'https://kitsu.io/api/edge'

interface CachedInfo extends AnimeInfo {
  fetchedAt: number
  /** lastmod do sitemap quando a página foi lida */
  lastmod?: string
}

interface CacheFile {
  version: 1
  entries: AnimeEntry[]
  entriesAt: number
  info: Record<string, CachedInfo>
}

const kitsuSlugIds = new Map<string, Promise<string | undefined>>()

/** "one-piece" → "12", pela API do Kitsu (com cache). */
function kitsuIdForSlug(slug: string): Promise<string | undefined> {
  let p = kitsuSlugIds.get(slug)
  if (!p) {
    p = fetch(`${KITSU}/anime?filter[slug]=${encodeURIComponent(slug)}&fields[anime]=slug`, {
      headers: { accept: 'application/vnd.api+json' },
      signal: AbortSignal.timeout(15_000),
    })
      .then(async (res) => (res.ok ? ((await res.json()) as { data?: { id?: string }[] }).data?.[0]?.id : undefined))
      .catch(() => undefined)
      .then((id) => {
        if (!id) kitsuSlugIds.delete(slug)
        return id
      })
    kitsuSlugIds.set(slug, p)
  }
  return p
}

function link(map: Map<string, string[]>, key: string, slug: string): void {
  const list = map.get(key) ?? []
  if (!list.includes(slug)) list.push(slug)
  map.set(key, list)
}

function unlink(map: Map<string, string[]>, key: string, slug: string): void {
  const list = (map.get(key) ?? []).filter((s) => s !== slug)
  if (list.length) map.set(key, list)
  else map.delete(key)
}

export class Catalog {
  private entries: AnimeEntry[] = []
  private entriesAt = 0
  private info = new Map<string, CachedInfo>()
  private byKitsu = new Map<string, string[]>()
  private byMal = new Map<string, string[]>()
  private releases = new Map<string, { at: number; list: Release[] }>()
  private saveTimer: NodeJS.Timeout | null = null
  private crawling = false
  private readonly file: string
  private readonly client: EraiClient

  private readonly seedFile?: string

  /** `seedFile`: catálogo pronto para a primeira vez (num servidor novo, sem esperar ler 2.500 páginas) */
  constructor(client: EraiClient, cacheDir: string, seedFile?: string) {
    this.client = client
    this.file = path.join(cacheDir, 'catalog.json')
    this.seedFile = seedFile
  }

  async load(): Promise<void> {
    for (const file of [this.file, this.seedFile]) {
      if (!file) continue
      try {
        const data = JSON.parse(await readFile(file, 'utf8')) as CacheFile
        if (data.version !== 1) continue
        this.entries = data.entries
        // o pronto pode ser antigo: o sitemap é relido logo, e só as páginas que mudaram são lidas de novo
        this.entriesAt = file === this.file ? data.entriesAt : 0
        for (const [slug, i] of Object.entries(data.info)) this.remember(slug, i)
        return
      } catch {
        // não existe ou estragou: tenta o próximo
      }
    }
  }

  private remember(slug: string, i: CachedInfo): void {
    const old = this.info.get(slug)
    if (old?.kitsuId) unlink(this.byKitsu, old.kitsuId, slug)
    if (old?.malId) unlink(this.byMal, old.malId, slug)
    this.info.set(slug, i)
    if (i.kitsuId) link(this.byKitsu, i.kitsuId, slug)
    if (i.malId) link(this.byMal, i.malId, slug)
  }

  /** Slugs da Erai-raws que apontam para esse número do MyAnimeList. */
  slugsForMal(malId: string): string[] {
    return this.byMal.get(malId) ?? []
  }

  private scheduleSave(): void {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      void this.save()
    }, 5_000)
  }

  async save(): Promise<void> {
    const data: CacheFile = { version: 1, entries: this.entries, entriesAt: this.entriesAt, info: Object.fromEntries(this.info) }
    await mkdir(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(data))
    await rename(tmp, this.file)
  }

  /** Lista de animes do sitemap (wp-sitemap-posts-anime_list-N.xml), renovada a cada 12 h. */
  async refreshEntries(force = false): Promise<AnimeEntry[]> {
    if (!force && this.entries.length && Date.now() - this.entriesAt < SITEMAP_TTL) return this.entries
    const index = await this.client.text(`${BASE}/wp-sitemap.xml`)
    const maps = [...index.matchAll(/<loc>([^<]*wp-sitemap-posts-anime_list-\d+\.xml)<\/loc>/g)].map((m) => m[1])
    const all: AnimeEntry[] = []
    for (const url of maps) all.push(...parseSitemap(await this.client.text(url)))
    if (all.length) {
      this.entries = all
      this.entriesAt = Date.now()
      this.scheduleSave()
    }
    return this.entries
  }

  get size(): number {
    return this.entries.length
  }

  get indexed(): number {
    return this.entries.filter((e) => this.info.has(e.slug)).length
  }

  private needsFetch(e: AnimeEntry): boolean {
    const i = this.info.get(e.slug)
    return !i || (!!e.lastmod && i.lastmod !== e.lastmod)
  }

  /** Lê (ou relê, se mudou) a página pública de um anime. */
  async fetchInfo(slug: string, low = false): Promise<CachedInfo> {
    const html = await this.client.text(`${BASE}/anime-list/${slug}/`, false, low)
    const lastmod = this.entries.find((e) => e.slug === slug)?.lastmod
    const info: CachedInfo = { ...parseAnimePage(html, slug), fetchedAt: Date.now(), ...(lastmod ? { lastmod } : {}) }
    if (!info.kitsuId && info.kitsuSlug) {
      const id = await kitsuIdForSlug(info.kitsuSlug)
      if (id) info.kitsuId = id
    }
    this.remember(slug, info)
    this.scheduleSave()
    return info
  }

  async getInfo(slug: string): Promise<CachedInfo | undefined> {
    const known = this.info.get(slug)
    if (known) return known
    if (!this.entries.some((e) => e.slug === slug)) return undefined
    return this.fetchInfo(slug)
  }

  /** Percorre o catálogo em segundo plano, dos atualizados há menos tempo para os mais antigos. */
  async crawl(log: (msg: string) => void = () => {}): Promise<void> {
    if (this.crawling) return
    this.crawling = true
    try {
      await this.refreshEntries()
      const todo = this.entries
        .filter((e) => this.needsFetch(e))
        .sort((a, b) => (b.lastmod ?? '').localeCompare(a.lastmod ?? ''))
      if (!todo.length) return
      log(`Lendo ${todo.length} páginas de anime da Erai-raws em segundo plano…`)
      let done = 0
      await Promise.all(
        Array.from({ length: 3 }, async () => {
          for (let e = todo.shift(); e; e = todo.shift()) {
            try {
              await this.fetchInfo(e.slug, true)
            } catch (err) {
              log(`  falhou ${e.slug}: ${err instanceof Error ? err.message : err}`)
            }
            if (++done % 100 === 0) log(`  ${done} lidas (${this.indexed}/${this.size} no índice)`)
          }
        }),
      )
      await this.save()
      log(`Catálogo completo: ${this.indexed}/${this.size} animes, ${this.byKitsu.size} com número do Kitsu.`)
    } finally {
      this.crawling = false
    }
  }

  /** Itens para a lista do Stremio; com `search`, filtra pelo nome. */
  list(opts: { search?: string; sort?: 'name' | 'recent' }): { slug: string; name: string; info?: CachedInfo }[] {
    const rows = this.entries.map((e) => {
      const info = this.info.get(e.slug)
      return { slug: e.slug, name: info?.name ?? nameFromSlug(e.slug), info, lastmod: e.lastmod ?? '' }
    })
    let out = rows
    if (opts.search) {
      const words = normalizeName(opts.search).split(' ').filter(Boolean)
      out = rows
        .map((r) => {
          const hay = `${normalizeName(r.name)} ${r.slug.replace(/-/g, ' ')}`
          const hits = words.filter((w) => hay.includes(w)).length
          return { r, hits, exact: normalizeName(r.name).startsWith(words.join(' ')) }
        })
        .filter((x) => x.hits === words.length)
        .sort((a, b) => Number(b.exact) - Number(a.exact) || a.r.name.length - b.r.name.length)
        .map((x) => x.r)
    } else if (opts.sort === 'recent') {
      out = [...rows].sort((a, b) => b.lastmod.localeCompare(a.lastmod))
    } else {
      out = [...rows].sort((a, b) => a.name.localeCompare(b.name))
    }
    return out
  }

  /**
   * Slugs da Erai-raws que apontam para esse número do Kitsu. Se o índice ainda não chegou nele,
   * pergunta ao Kitsu os nomes do anime e confere as páginas com nome parecido.
   */
  async slugsForKitsu(kitsuId: string): Promise<string[]> {
    const known = this.byKitsu.get(kitsuId)
    if (known?.length) return known
    await this.refreshEntries()
    let titles: string[] = []
    try {
      const res = await fetch(`${KITSU}/anime/${kitsuId}`, {
        headers: { accept: 'application/vnd.api+json' },
        signal: AbortSignal.timeout(15_000),
      })
      if (res.ok) {
        const a = ((await res.json()) as { data?: { attributes?: Record<string, unknown> } }).data?.attributes ?? {}
        const t = (a.titles ?? {}) as Record<string, unknown>
        titles = [a.canonicalTitle, t.en_jp, t.en, t.en_us, ...(Array.isArray(a.abbreviatedTitles) ? a.abbreviatedTitles : []), a.slug]
          .filter((x): x is string => typeof x === 'string' && !!x.trim())
      }
    } catch {
      // sem Kitsu: fica só com o que o índice já sabe
    }
    const wanted = new Set(titles.map((t) => normalizeName(t).replace(/ /g, '-')))
    const candidates = this.entries
      .filter((e) => wanted.has(e.slug) || [...wanted].some((w) => w.length > 3 && e.slug.startsWith(w)))
      .filter((e) => !this.info.has(e.slug) || this.needsFetch(e))
      .slice(0, 8)
    for (const e of candidates) {
      try {
        await this.fetchInfo(e.slug)
      } catch {
        // página fora do ar: segue com as outras
      }
    }
    return this.byKitsu.get(kitsuId) ?? []
  }

  /** Lançamentos de um anime: tabela da página (com login) e feed RSS (com token), sem repetidos. */
  async releasesFor(slug: string): Promise<Release[]> {
    const cached = this.releases.get(slug)
    if (cached && Date.now() - cached.at < RELEASES_TTL) return cached.list
    const errors: string[] = []
    const lists: Release[][] = []
    if (this.client.hasLogin) {
      try {
        lists.push(await this.client.pageReleases(slug))
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err))
      }
    }
    if (this.client.hasFeed) {
      try {
        const { releases, general } = await this.client.feed(slug)
        if (general) {
          const info = await this.getInfo(slug)
          const names = new Set([normalizeName(info?.name ?? ''), slug.replace(/-/g, ' ')].filter(Boolean))
          lists.push(releases.filter((r) => names.has(releaseShowName(r.title))))
        } else {
          lists.push(releases)
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err))
      }
    }
    if (!lists.length && errors.length) throw new Error(errors.join(' | '))
    const seen = new Map<string, Release>()
    for (const r of lists.flat()) {
      const old = seen.get(r.infoHash)
      seen.set(r.infoHash, old ? { ...r, ...old, size: old.size ?? r.size, subtitles: old.subtitles ?? r.subtitles } : r)
    }
    const list = [...seen.values()]
    this.releases.set(slug, { at: Date.now(), list })
    return list
  }
}

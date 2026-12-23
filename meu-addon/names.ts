// O ViStream pede cada vídeo por número ("mal:20:5", "tt0409591:1:5"); o seu site usa nomes. Aqui o
// número vira os nomes do anime, do filme ou da série, em português também, para procurar no site.
import { nameKey, readText, type Video } from './page.ts'

// o ViStream desiste em 15 s, contando a leitura da página que vem depois
const TIMEOUT_MS = 5_000
const SEARCH_MS = 2_000

export interface Names {
  /** o nome no catálogo do app */
  title: string
  names: string[]
  year?: number
  /** é a continuação de outro anime: "Overlord II" é a 2ª temporada de "Overlord" */
  sequel?: boolean
  /** os nomes do anime que vem antes: sem número, são da 1ª temporada, não desta */
  before?: string[]
}

export interface Wanted {
  title: string
  movie: boolean
  /** "T1E5"; vazio em filmes e em animes por número do MyAnimeList */
  code: string
  episode: number | null
  year?: number
  targets: { key: string; season: number }[]
}

async function getJson(url: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`${new URL(url).hostname} respondeu com erro ${res.status}`)
  return res.json()
}

const strings = (list: unknown[]) => list.filter((x): x is string => typeof x === 'string' && x.trim() !== '')

/** Nomes em português e inglês de um filme, série ou anime no Wikidata, pelo número do IMDb ou do MyAnimeList. */
async function wikidataNames(property: 'P345' | 'P4086', id: string): Promise<string[]> {
  const query = `SELECT ?n WHERE { ?i wdt:${property} "${id}" . { ?i rdfs:label ?n } UNION { ?i skos:altLabel ?n } FILTER(LANG(?n) IN ("pt","pt-br","en")) }`
  const data = (await getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
    headers: { 'user-agent': 'site-addon/1.0', accept: 'application/sparql-results+json' },
  })) as { results?: { bindings?: { n?: { value?: unknown } }[] } }
  return strings((data.results?.bindings ?? []).map((b) => b.n?.value))
}

/** "Demon Slayer: Kimetsu no Yaiba" → "Demon Slayer" */
const beforeColon = (name: string) => name.match(/^(.{3,}?)\s*:\s/)?.[1]
const keyOf = (name: string) => nameKey(readText(name).name)

interface AniTitle {
  title?: { romaji?: unknown; english?: unknown } | null
  synonyms?: unknown[] | null
}
const titlesOf = (m: AniTitle) => strings([m.title?.english, m.title?.romaji, ...(m.synonyms ?? [])])

async function animeNames(idMal: string): Promise<Names | null> {
  const query = `query($id:Int){Media(idMal:$id,type:ANIME){title{romaji english} synonyms seasonYear
    relations{edges{relationType node{type title{romaji english} synonyms}}}}}`
  const [ani, wiki] = await Promise.allSettled([
    getJson('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query, variables: { id: Number(idMal) } }),
    }),
    wikidataNames('P4086', idMal),
  ])
  if (ani.status === 'rejected') throw ani.reason
  type Edge = { relationType?: string; node?: (AniTitle & { type?: string }) | null }
  const media = (ani.value as { data?: { Media?: (AniTitle & { seasonYear?: number | null; relations?: { edges?: Edge[] | null } | null }) | null } }).data?.Media
  if (!media) return null
  const names = titlesOf(media)
  const edges = media.relations?.edges ?? []
  const earlier = edges.filter((e) => e.node?.type === 'ANIME' && (e.relationType === 'PREQUEL' || e.relationType === 'PARENT'))
  const sequel = earlier.length > 0
  // numa continuação, o Wikidata e o começo do nome falam da 1ª temporada
  if (!sequel) {
    const others = new Set(edges.filter((e) => e.node?.type === 'ANIME').flatMap((e) => titlesOf(e.node!)).map(keyOf))
    names.push(...strings(names.map(beforeColon)).filter((n) => !others.has(keyOf(n))))
    if (wiki.status === 'fulfilled') names.push(...wiki.value)
  }
  return { title: names[0] ?? '', names, sequel, before: earlier.flatMap((e) => titlesOf(e.node!)), ...(media.seasonYear ? { year: media.seasonYear } : {}) }
}

async function imdbNames(id: string, movie: boolean): Promise<Names | null> {
  const type = movie ? 'movie' : 'series'
  const base = 'https://v3-cinemeta.strem.io'
  const [cine, wiki] = await Promise.allSettled([getJson(`${base}/meta/${type}/${id}.json`), wikidataNames('P345', id)])
  if (cine.status === 'rejected' && wiki.status === 'rejected') throw cine.reason
  const meta = cine.status === 'fulfilled' ? (cine.value as { meta?: { name?: unknown; year?: unknown } | null }).meta : null
  const names = strings([meta?.name, ...(wiki.status === 'fulfilled' ? wiki.value : [])])
  if (!names.length) return null
  const short = typeof meta?.name === 'string' ? beforeColon(meta.name) : undefined
  if (short) {
    // "Naruto: Shippuden" não pode virar "Naruto", que é outra série; nem o filme "Dragon Ball Super:
    // Broly" virar a série. Sem resposta, fica sem o nome curto
    const others = await Promise.all(
      ['movie', 'series'].map((t) => getJson(`${base}/catalog/${t}/top/search=${encodeURIComponent(short)}.json`, {}, SEARCH_MS)),
    ).catch(() => null)
    const taken = others?.flatMap((o) => strings(((o as { metas?: { name?: unknown }[] }).metas ?? []).map((m) => m.name)))
    // num filme, o começo do nome costuma ser o da série ou o do filme anterior
    if (taken && !movie && !taken.some((n) => keyOf(n) === keyOf(short))) names.push(short)
  }
  const year = Number(String(meta?.year ?? '').match(/\d{4}/)?.[0])
  return { title: names[0], names, ...(year ? { year } : {}) }
}

const ROMAN: Record<string, number> = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6 }

/** Os nomes que valem para este pedido, cada um com a temporada em que o site o poria. */
export function targetsOf(found: Names, season: number | null, aliases: Record<string, string> = {}): Wanted['targets'] {
  const all = [...found.names]
  const keys = new Set(all.map(keyOf))
  for (const [site, catalog] of Object.entries(aliases)) if (keys.has(keyOf(catalog))) all.push(site)
  const before = new Set((found.before ?? []).map(keyOf))
  const targets = new Map<string, Wanted['targets'][number]>()
  const add = (name: string, s: number) => {
    const key = nameKey(name)
    if (key.length > 1) targets.set(`${key}|${s}`, { key, season: s })
  }
  for (const raw of all) {
    const said = readText(raw)
    // "Fairy Tail" também aparece como nome da 2ª temporada, mas no site é a 1ª
    if (season !== null || said.season !== null || !before.has(nameKey(said.name))) add(said.name, season ?? said.season ?? 1)
    const last = found.sequel && said.season === null && said.name.match(/^(.+) (\d|ii|iii|iv|vi?)$/)
    if (last) add(last[1], ROMAN[last[2]] ?? Number(last[2]))
  }
  return [...targets.values()]
}

export function createLookup(aliases: Record<string, string> = {}) {
  const cache = new Map<string, Promise<Names | null>>()
  /** "series/mal:20:5", "movie/tt0245429"; null se o número é de um catálogo que não dá para consultar */
  return async function lookup(id: string): Promise<Wanted | null> {
    const m = id.match(/^(movie|series)\/(?:mal:(\d+)(?::(\d+))?|(tt\d+)(?::(\d+):(\d+))?)$/)
    if (!m) return null
    const movie = m[1] === 'movie'
    const key = m[2] ? `mal:${m[2]}` : `${m[1]}/${m[4]}`
    let promise = cache.get(key)
    if (!promise) {
      promise = m[2] ? animeNames(m[2]) : imdbNames(m[4], movie)
      cache.set(key, promise)
      promise.catch(() => cache.delete(key))
    }
    const found = await promise
    if (!found) return null
    const season = m[5] ? Number(m[5]) : null
    const episode = movie ? null : Number(m[3] ?? m[6])
    if (!movie && !Number.isInteger(episode)) return null
    return {
      title: found.title,
      movie,
      episode,
      code: season !== null ? `T${season}E${episode}` : '',
      ...(found.year ? { year: found.year } : {}),
      targets: targetsOf(found, season, aliases),
    }
  }
}

/** 'exact': é o vídeo pedido; 'pack': é um torrent com vários episódios, e este está dentro. */
export function matches(video: Video, wanted: Wanted): 'exact' | 'pack' | null {
  const hit = (name: string, season: number | null) => wanted.targets.some((t) => t.key === nameKey(name) && t.season === (season ?? 1))
  // o ano separa uma obra da refilmagem; os catálogos divergem em um ou dois anos
  const near = (y?: number) => y === undefined || wanted.year === undefined || Math.abs(y - wanted.year) <= 2
  // número solto no fim do nome: pode ser do nome ("Mob Psycho 100"), o ano, a temporada ou o episódio
  const loose = video.names.flatMap((n) => {
    const m = n.match(/^(.+?) (\d{1,4})$/)
    return m ? [{ name: m[1], n: Number(m[2]) }] : []
  })
  const isYear = (n: number) => n >= 1900 && n < 2100

  if (wanted.movie) {
    if (video.episode !== null || video.season !== null || video.seasons || (video.kind === 'torrent' && video.whole)) return null
    if (near(video.year) && video.names.some((n) => hit(n, 1))) return 'exact'
    return loose.some((l) => isYear(l.n) && near(l.n) && hit(l.name, 1)) ? 'exact' : null
  }

  const e = wanted.episode!
  if (video.film) return null
  // nas temporadas seguintes, o ano da página costuma ser o da estreia da série
  if (wanted.targets.every((t) => t.season === 1) && ![video.year, ...loose.map((l) => l.n).filter(isYear)].every(near)) return null
  if (video.episode === null) {
    const { seasons } = video
    if (seasons) {
      const inside = wanted.targets.some((t) => t.season >= seasons[0] && t.season <= seasons[1] && video.names.some((n) => nameKey(n) === t.key))
      return video.kind === 'torrent' && inside ? 'pack' : null
    }
    if (loose.some((l) => l.n === e && hit(l.name, video.season))) return 'exact'
    const named = video.names.some((n) => hit(n, video.season)) || loose.some((l) => isYear(l.n) && hit(l.name, video.season))
    return video.kind === 'torrent' && named ? 'pack' : null
  }
  const named =
    video.names.some((n) => hit(n, video.season)) || (video.season === null && loose.some((l) => (isYear(l.n) ? hit(l.name, 1) : hit(l.name, l.n))))
  if (!named) return null
  if (video.end !== undefined) return video.kind === 'torrent' && video.episode <= e && e <= video.end ? 'pack' : null
  return video.episode === e ? 'exact' : null
}

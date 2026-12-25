// O que os sites de anime feitos com o tema DooPlay do WordPress têm em comum: a página de busca, a lista de
// episódios (cada site mexeu nela do seu jeito), as opções de player e o passo do Blogger. Cada site diz só
// onde buscar e como ler os vídeos da página dele; o caminho do pedido até as versões é o mesmo (siteStreams).
// A leitura é por texto: roda igual no navegador antigo da TV e nos testes.
import type { AddonStream } from '../addons'
import { bloggerVideos, findOnSite, parseAsk, pickNumbered, PLAYER_UA, quiet, version } from './base'
import type { Ask, Found, Numbered, SiteDeps } from './base'

/** Todas as vezes que o padrão aparece no texto (o navegador da TV não tem `matchAll`). */
function each(re: RegExp, text: string): RegExpExecArray[] {
  const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  const out: RegExpExecArray[] = []
  for (let m = all.exec(text); m; m = all.exec(text)) {
    out.push(m)
    if (m[0] === '') all.lastIndex++
  }
  return out
}

const NAMED: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'", nbsp: ' ' }

/** O texto de um pedaço de HTML: sem as tags e com as entidades desfeitas ("&#8211;" é o travessão dos títulos). */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
      if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? whole
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole
    })
    .replace(/\s+/g, ' ')
    .trim()
}

/** O valor de um atributo de uma tag, com aspas simples ou duplas. */
function attr(tag: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)
  return m ? (m[1] ?? m[2]) : null
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

/** Vários trabalhos de uma vez, cada um por sua conta: o que falha não derruba os outros (ver `quiet`). */
export async function gather<T>(works: Promise<T[]>[]): Promise<T[]> {
  const lists = await Promise.all(works.map(quiet))
  return lists.reduce<T[]>((all, list) => all.concat(list), [])
}

/** O endereço, se for do site; página que manda abrir outro lugar não é obedecida. */
export function inSite(origin: string, url: string): string {
  if (url !== origin && !url.startsWith(`${origin}/`)) throw new Error(`Endereço de fora do site: ${url}`)
  return url
}

/** Um resultado da busca do site: a página de um anime (uma temporada, ou todas) ou de um filme. */
export interface SiteEntry {
  url: string
  /** o nome que o site dá */
  title: string
  /** os nomes para comparar com os do Kitsu: o do site primeiro, depois os alternativos */
  names: string[]
  /** filme com página própria, já com os players (sem lista de episódios) */
  movie: boolean
}

/**
 * Os nomes de "Título Alternativo: a, b, c Sinopse: …" (o começo do texto de muitos animes). Valem ouro para
 * comparar: há site que escreve o nome principal errado ("Sousou no Friere") ou só em português.
 */
function alternatives(text: string): string[] {
  const m = /^T[ií]tulo Alternativo:\s*([\s\S]*)$/i.exec(text)
  if (!m) return []
  const list = m[1].split(/\s+Sinopse:/i)[0]
  const names = list.split(',').map((n) => n.trim())
  // o site corta o texto com "...": se cortou no meio da lista, o último nome veio pela metade
  if (/(\.\.\.|…)$/.test(list)) names.pop()
  // nome só em japonês não tem o que comparar com os do Kitsu
  return names.filter((n) => /[a-z]/i.test(n))
}

const unique = (list: string[]) => list.filter((n, i) => n && list.indexOf(n) === i)

/** Os resultados da página de busca do tema (blocos "result-item"). */
export function parseResults(html: string): SiteEntry[] {
  return html
    .split(/<div class=["']result-item["']>/)
    .slice(1)
    .flatMap((piece): SiteEntry[] => {
      // o último bloco leva o resto da página junto: fica só o resultado
      const block = piece.split('</article>')[0]
      const link = /<div class=["']title["']>\s*<a href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/.exec(block)
      if (!link) return []
      const title = plainText(link[2])
      const text = /<div class=["']contenido["']>\s*<p>([\s\S]*?)<\/p>/.exec(block)
      return [
        {
          url: link[1],
          title,
          names: unique([title, ...alternatives(text ? plainText(text[1]) : '')]),
          movie: /<span class=["']movies["']>/.test(block),
        },
      ]
    })
}

/** Os resultados da busca em cartazes (Animes Online CC): o nome está no `alt` da imagem. */
export function parsePosters(html: string): SiteEntry[] {
  return each(/<article[^>]*class="item([^"]*)"[^>]*>\s*<div class="poster">\s*<a href="([^"]+)">\s*<img[^>]*\salt="([^"]*)"/, html).map((m) => {
    const title = plainText(m[3])
    return { url: m[2], title, names: [title], movie: /\bmovies\b/.test(m[1]) }
  })
}

export interface SiteEpisode extends Numbered {
  url: string
}

/** As formas em que os sites escrevem um episódio da lista; cada uma devolve o número (como texto) e o endereço. */
const SHAPES: { re: RegExp; read: (m: RegExpExecArray) => [string, string] }[] = [
  // cartões com o número num atributo (AnimeQ): "1", "01", "1022.5" e até "1108-5"
  {
    re: /<div class=["']episode-card["'][^>]*\sdata-episode-number=["']([^"']*)["'][^>]*>\s*<a href=["']([^"']+)["']/,
    read: (m) => [m[1].trim().replace(/-/g, '.'), m[2]],
  },
  // "Ep - 3" (tema padrão) ou "2 - 3" (temporada - episódio): o número do episódio é o último
  {
    re: /<div class=["']numerando["']>([^<]*)<\/div>\s*<div class=["']episodiotitle["'][^>]*>\s*<a href=["']([^"']+)["']/,
    read: (m) => [/(\d+(?:\.\d+)?)\s*$/.exec(m[1])?.[1] ?? '', m[2]],
  },
  // sem "numerando" (BetterAnime): o número abre o texto do link, "3 - Episódio"
  {
    re: /<div class=["']episodiotitle["'][^>]*>\s*<a href=["']([^"']+)["'][^>]*>\s*(\d+(?:\.\d+)?)\s*-/,
    read: (m) => [m[2], m[1]],
  },
]

/**
 * Os episódios da página de um anime, com a temporada do jeito do site. Especiais ("Temporada ep", episódio 1022.5)
 * ficam de fora: não entram na conta de ninguém. O mesmo endereço repetido entra uma vez só.
 */
export function listEpisodes(html: string): SiteEpisode[] {
  const pieces = html.split(/<div class=["']se-c["']/)
  // sem temporadas na página, vale a lista inteira
  const chunks = pieces.length > 1 ? pieces.slice(1) : pieces
  const seen = new Set<string>()
  const out: SiteEpisode[] = []
  for (const chunk of chunks) {
    const said = pieces.length > 1 ? /<span class=["']se-t[^"']*["']>\s*([^<]*?)\s*</.exec(chunk) : null
    const season = said ? Number(said[1]) : null
    if (said && !(Number.isInteger(season) && said[1] !== '')) continue
    const shape = SHAPES.find((s) => s.re.test(chunk))
    if (!shape) continue
    for (const m of each(shape.re, chunk)) {
      const [text, url] = shape.read(m)
      const number = Number(text)
      if (text === '' || !Number.isInteger(number) || number <= 0 || seen.has(url)) continue
      seen.add(url)
      out.push({ season, number, url })
    }
  }
  return out
}

/** O primeiro de cada número: há página que repete um episódio com o segundo link apontando para outro lugar. */
export function firstOfEach<E extends SiteEpisode>(list: E[]): E[] {
  const seen = new Set<string>()
  return list.filter((e) => {
    const key = `${e.season}:${e.number}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * O episódio pedido na página. É o `pickNumbered` da base com uma trava a mais: pedido sem temporadas anteriores
 * na conta só vale na primeira temporada da página, ou em site de contagem corrida. Se o número só existe numa
 * temporada de depois que recomeça a contagem, é outro episódio (o site reparte diferente do Kitsu, ou não tem o pedido).
 */
export function pickEpisode<E extends SiteEpisode>(episodes: E[], ask: Ask, before: number): E | null {
  const picked = pickNumbered(episodes, ask.number + before, before, ask.movie)
  if (!picked || ask.movie || before > 0) return picked
  const season = picked.season ?? 1
  const earlier = new Set(episodes.filter((e) => (e.season ?? 1) < season).map((e) => e.number))
  const restarted = episodes.some((e) => (e.season ?? 1) === season && earlier.has(e.number))
  return restarted ? null : picked
}

export interface PlayerOption {
  /** o nome da opção: "Dublado", "Legendado" */
  name: string
  src: string
}

/** Os players que já vêm prontos na página do episódio (tema antigo): um iframe por opção, com o nome na lista de abas. */
export function framedOptions(html: string): PlayerOption[] {
  const names = new Map(
    each(/<a class=["']options["'] href=["']#(option-\d+)["']>([\s\S]*?)<\/a>/, html).map((m): [string, string] => [m[1], plainText(m[2])]),
  )
  return each(/<div id=["'](option-\d+)["'][^>]*>\s*<iframe[^>]*\ssrc=["']([^"']+)["']/, html).map((m) => ({
    name: names.get(m[1]) ?? '',
    src: m[2].replace(/&amp;/g, '&'),
  }))
}

export interface DooOption {
  post: string
  type: string
  nume: string
  /** o nome da opção no site: "Blog", "FHD" */
  title: string
}

/** As opções de player que o tema busca depois, uma a uma (`dooEmbed`). O trailer não é opção de vídeo. */
export function dooOptions(html: string): DooOption[] {
  return each(/<li\b([^>]*\bdooplay_player_option\b[^>]*)>([\s\S]*?)<\/li>/, html).flatMap((m): DooOption[] => {
    const [post, type, nume] = ['data-post', 'data-type', 'data-nume'].map((name) => attr(m[1], name) ?? '')
    // os três vão para o endereço do pedido: só o que o tema escreve (números e "tv"/"movie")
    if (!/^\d+$/.test(post) || !/^\w+$/.test(type) || !/^\d+$/.test(nume)) return []
    const title = /<span class=["']title["']>([\s\S]*?)<\/span>/.exec(m[2])
    return [{ post, type, nume, title: title ? plainText(title[1]) : '' }]
  })
}

/** Pergunta ao site o player de uma opção. Devolve o endereço que iria no iframe; null se o site não disse. */
export async function dooEmbed(origin: string, option: DooOption, get: (url: string) => Promise<string>): Promise<string | null> {
  const body = parseJson(await get(`${origin}/wp-json/dooplayer/v2/${option.post}/${option.type}/${option.nume}`))
  const url = (body as { embed_url?: unknown } | null)?.embed_url
  return typeof url === 'string' && url ? url : null
}

/** O que vem em "source=" no endereço do player do próprio site (o vídeo, ou o token do Blogger disfarçado). */
export function embedSource(embed: string): string | null {
  const m = /[?&]source=([^&#]+)/.exec(embed)
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}

/** Um vídeo achado numa página, pronto para virar versão. */
export interface SiteVideo {
  url: string
  dub: boolean
  height?: number
  ua?: string
  referer?: string
  /** um aviso do site sobre este vídeo, para a linha de baixo da versão */
  note?: string
}

/**
 * As qualidades de um vídeo do Blogger, a melhor primeiro. Todas vão com `ua`: o endereço sai assinado para quem
 * pediu a página do vídeo (o ajudante, como PLAYER_UA), e o player tem de se apresentar igual. Apagado: nada.
 */
export async function bloggerOf(url: string, dub: boolean, deps: Pick<SiteDeps, 'getText'>): Promise<SiteVideo[]> {
  return (await bloggerVideos(url, deps)).map((v) => ({ url: v.url, height: v.height, dub, ua: PLAYER_UA }))
}

/** O que cada site diz de si para o caminho comum. */
export interface Site {
  /** o nome da fonte, como aparece na lista de versões */
  fonte: string
  /** procura por um nome no site */
  search: (query: string) => Promise<SiteEntry[]>
  /** uma página do site como texto */
  page: (url: string) => Promise<string>
  /** os episódios da página de um anime; sem dizer, `listEpisodes` com o primeiro de cada número */
  episodes?: (html: string) => SiteEpisode[]
  /** os vídeos da página de um episódio (ou de um filme); `dub` é o que o nome do anime no site diz */
  videos: (html: string, dub: boolean) => Promise<SiteVideo[]>
  /**
   * O site junta as temporadas na página da primeira. Vale para o caso de ele ter também uma página só da temporada
   * pedida que não traz o episódio (vazia, ou só a dublada): aí a página da primeira é tentada em seguida.
   */
  seasonsTogether?: boolean
}

/** "Jujutsu Kaisen 0: O Filme" no site é o "Jujutsu Kaisen 0" do Kitsu. */
const filmless = (name: string) => name.replace(/\b(?:o filme|the movie|filme|movie)\b/gi, ' ')

/** Onde o pedido caiu no site, quando a conta passou por temporadas anteriores (a pessoa confere se é o episódio certo). */
function where(title: string, episode: SiteEpisode): string {
  return `No site: ${title}, ${episode.season == null ? '' : `temporada ${episode.season}, `}episódio ${episode.number}`
}

/**
 * Do pedido ("series/kitsu:ID:EP" ou "movie/kitsu:ID") às versões, num site: acha o anime pelo nome (na dúvida,
 * nenhum), abre só as páginas que casaram (a dublada e a legendada), cai no episódio e lê os vídeos dele.
 */
export async function siteStreams(path: string, deps: SiteDeps, site: Site): Promise<AddonStream[]> {
  const ask = parseAsk(path)
  if (!ask) return []
  const wanted = await deps.anime(ask.kitsuId)

  // a temporada pedida e a anterior perguntam pelo mesmo nome ("Jujutsu Kaisen"): o site ouve uma vez só
  const asked = new Map<string, Promise<SiteEntry[]>>()
  const search = (query: string) => {
    let found = asked.get(query)
    if (!found) {
      // página de filme não serve a pedido de episódio (o contrário é conferido adiante, pela lista de episódios)
      found = site.search(query).then((list) => (ask.movie ? list : list.filter((e) => !e.movie)))
      asked.set(query, found)
    }
    return found
  }
  const names = (entry: SiteEntry) => (ask.movie ? [...entry.names, ...entry.names.map(filmless)] : entry.names)
  const found = await findOnSite(wanted, ask.movie, deps, { search, names })
  if (!found) return []
  const name = wanted.titles[0] ?? found.items[0].item.title

  const fromEntry = async (entry: SiteEntry, dub: boolean, before: number): Promise<AddonStream[]> => {
    let html = await site.page(entry.url)
    let note: string | undefined
    if (!entry.movie) {
      const episodes = (site.episodes ?? ((page: string) => firstOfEach(listEpisodes(page))))(html)
      // filme em site que só tem páginas de série: só se a página tiver um vídeo só; senão é a série de nome igual
      if (ask.movie && episodes.length !== 1) return []
      const episode = pickEpisode(episodes, ask, before)
      if (!episode) return []
      if (before > 0) note = where(entry.title, episode)
      html = await site.page(episode.url)
    }
    const videos = await site.videos(html, dub)
    return [...videos]
      .sort((a, b) => (b.height ?? 0) - (a.height ?? 0))
      .map((v) => version(site.fonte, ask, name, { ...v, note: [note, v.note].filter(Boolean).join(' · ') || undefined }))
  }
  // uma página que falha (fora do ar, mudou) não derruba a outra
  const from = (hit: Found<SiteEntry>) => gather(hit.items.map(({ item, dub }) => fromEntry(item, dub, hit.before)))

  const streams = await from(found)
  if (streams.length || !site.seasonsTogether || ask.movie || found.before > 0 || !wanted.prequel) return streams
  // a página só desta temporada não deu nada: procura de novo sem ela, e a busca volta até a página da primeira
  const tried = new Set(found.items.map(({ item }) => item.url))
  const others = (query: string) => search(query).then((list) => list.filter((e) => !tried.has(e.url)))
  const again = await findOnSite(wanted, false, deps, { search: others, names })
  return again ? from(again) : []
}

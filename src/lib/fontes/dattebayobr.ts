// Fonte embutida do site DattebayoBR: animes dublados e legendados em português, em vídeo direto (mp4).
// O site tem uma página por temporada, com os nomes do MyAnimeList ("Jujutsu Kaisen 2nd Season"); a dublada é
// outra página, de nome terminado em " - Dublado". O vídeo fica num depósito que só entrega com assinatura,
// e quem assina é um serviço do próprio site, que só responde a quem diz que veio de lá.
import { embedded } from '../addons'
import type { AddonStream } from '../addons'
import { findOnSite, parseAsk, pickNumbered, quiet, siteDeps, version } from './base'
import type { Ask, Fonte, SiteDeps } from './base'

const NAME = 'DattebayoBR'
const SITE = 'https://www.dattebayo-br.com'
const SIGNER = 'https://ads.animeyabu.net/'
/** quantos episódios o site põe em cada página do anime */
const PER_PAGE = 24
/** quantas páginas de episódios são abertas até achar o pedido */
const MAX_PAGES = 4

interface Entry {
  title: string
  url: string
  /** quantos episódios a busca diz que a página tem ("849/?? Episódios"); null se não diz */
  episodes: number | null
}

interface Episode {
  /** o site não reparte a página em temporadas */
  season: null
  number: number
  url: string
}

interface Quality {
  /** como o site chama: SD, HD, FULLHD */
  label: string
  height: number | undefined
  url: string
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'", nbsp: ' ' }

/** O texto de um pedaço da página: sem "&amp;" e companhia, sem espaço sobrando. */
function plain(html: string): string {
  return html
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCharCode(Number(dec)))
    .replace(/&([a-z]+);/gi, (all: string, name: string) => ENTITIES[name.toLowerCase()] ?? all)
    .replace(/\s+/g, ' ')
    .trim()
}

/** Os animes de uma página de busca: só os que apontam para uma página de anime do próprio site. */
function parseSearch(page: string): Entry[] {
  return page
    .split(/<div class="ultimosAnimesHomeItem[ "]/)
    .slice(1)
    .flatMap((chunk): Entry[] => {
      const url = /href="([^"]+)"/.exec(chunk)?.[1] ?? ''
      const title = plain(/ultimosAnimesHomeItemInfosNome[^>]*>([^<]*)</.exec(chunk)?.[1] ?? '')
      const count = /ultimosAnimesHomeItemQntEps[^>]*>\s*(\d+)/.exec(chunk)?.[1]
      const ok = title && /^https:\/\/www\.dattebayo-br\.com\/(animes|anime-dublado)\/[^/?#]+$/.test(url)
      return ok ? [{ title, url, episodes: count ? Number(count) : null }] : []
    })
}

/** Os episódios de uma página do anime (24 por página, em ordem). "Episódio 12,5" fica com o número quebrado. */
function parseEpisodes(page: string): Episode[] {
  return page
    .split(/<div class="ultimosEpisodiosHomeItem[ "]/)
    .slice(1)
    .flatMap((chunk): Episode[] => {
      const video = /href="(\/videos\/\d+)"/.exec(chunk)?.[1]
      const label = plain(/ultimosEpisodiosHomeItemInfosNum[^>]*>([^<]*)</.exec(chunk)?.[1] ?? '')
      const said = /epis[oó]dio\s+(\d+(?:[.,]\d+)?)/i.exec(label)
      return video && said ? [{ season: null, number: Number(said[1].replace(',', '.')), url: `${SITE}${video}` }] : []
    })
}

const HEIGHT: Record<string, number> = { FULLHD: 1080, FHD: 1080, HD: 720 }
/** a ordem das qualidades, da melhor para a pior; a que o site inventar depois fica no fim */
const ORDER = ['FULLHD', 'FHD', 'HD', 'SD']

/**
 * As qualidades da página de um vídeo. Cada aba (SD, HD, FULLHD) tem um player com o endereço do arquivo;
 * player sem aba não entra: a página traz um a mais, de um arquivo que não existe.
 */
function parseQualities(page: string): Quality[] {
  const players = new Map<string, string>()
  for (const chunk of page.split(/<div class="playerContainer" id="/).slice(1)) {
    const id = /^(\d+)"/.exec(chunk)?.[1]
    const vid = /var vid\s*=\s*['"]([^'"]+)['"]/.exec(chunk)?.[1]
    if (id && vid && /^https:\/\//.test(vid)) players.set(id, vid)
  }
  const out: Quality[] = []
  const tab = /<div class="Aba[^"]*"[^>]*\baba-type="(\d+)"[^>]*>([^<]*)</g
  for (let m = tab.exec(page); m; m = tab.exec(page)) {
    const url = players.get(m[1])
    const label = plain(m[2]).toUpperCase()
    if (url && label) out.push({ label, height: HEIGHT[label.replace(/\s+/g, '')], url })
  }
  const rank = (q: Quality) => (ORDER.indexOf(q.label.replace(/\s+/g, '')) + 1 || ORDER.length + 1)
  return out.sort((a, b) => rank(a) - rank(b))
}

/**
 * O endereço que toca: o do arquivo mais a assinatura (vale uma hora). O assinador só responde a quem diz
 * que veio do site; a qualquer outro devolve uma resposta vazia. O vídeo assinado toca sem nada disso.
 */
async function sign(url: string, deps: SiteDeps): Promise<string> {
  const body = await deps.getText(`${SIGNER}?url=${encodeURIComponent(url)}`, { referer: `${SITE}/` })
  const signature = (JSON.parse(body) as { publicidade?: unknown }[] | null)?.[0]?.publicidade
  if (typeof signature !== 'string' || signature.charAt(0) !== '?') throw new Error('O DattebayoBR não assinou o vídeo.')
  return url + signature
}

/**
 * O episódio na página do anime. Em série longa a página do episódio E é perto da E/24, mas o site pula
 * episódios e a conta escorrega (a página 42 de One Piece vai do 990 ao 1013): olha a que abriu e anda
 * para a vizinha até achar.
 */
async function findEpisode(entry: Entry, count: number, movie: boolean, deps: SiteDeps): Promise<Episode | null> {
  const { url } = entry
  if (movie) return pickNumbered(parseEpisodes(await deps.getText(url)), 1, 0, true)
  // a busca diz quantos episódios há: não adianta abrir páginas além da última (uma de folga, se a conta estiver velha)
  const end = entry.episodes ? Math.max(1, Math.ceil(entry.episodes / PER_PAGE)) + 1 : Infinity
  const opened = new Set<number>()
  const starts = new Set<number>()
  let page = Math.min(end, Math.max(1, Math.ceil(count / PER_PAGE)))
  for (let i = 0; i < MAX_PAGES && page >= 1 && !opened.has(page); i++) {
    opened.add(page)
    const episodes = parseEpisodes(await deps.getText(page === 1 ? url : `${url}/page/${page}`))
    // página vazia: passou do fim da lista
    if (!episodes.length) {
      page -= 1
      continue
    }
    // cada página é um pedaço da lista: aqui vale o número do episódio, nunca a posição
    const hit = pickNumbered(episodes, count, 0, false)
    if (hit) return hit
    const first = Math.min(...episodes.map((e) => e.number))
    const last = Math.max(...episodes.map((e) => e.number))
    // o site devolveu a mesma página para outro número: não há mais páginas
    if (starts.has(first)) return null
    starts.add(first)
    if (count < first) page -= Math.max(1, Math.ceil((first - count) / PER_PAGE))
    else if (count > last) page = Math.min(end, page + Math.max(1, Math.ceil((count - last) / PER_PAGE)))
    // o número cairia no meio desta página e não está: o site não tem o episódio
    else return null
  }
  return null
}

/** Os vídeos de uma página do site (a legendada ou a dublada): uma versão por qualidade, a melhor primeiro. */
async function entryStreams(entry: Entry, dub: boolean, ask: Ask, name: string, before: number, deps: SiteDeps): Promise<AddonStream[]> {
  const count = ask.number + before
  const episode = await findEpisode(entry, count, ask.movie, deps)
  if (!episode) return []
  const qualities = parseQualities(await deps.getText(episode.url))
  // o site conta corrido e o pedido é da temporada: diz onde o episódio está lá
  const note = before > 0 ? `No site: ${entry.title.replace(/\s*-\s*dublado\s*$/i, '')}, episódio ${count}` : undefined
  // qualidade com aba e sem arquivo existe (dá erro só ao tocar): vão todas, e o player passa para a seguinte
  const signed = await Promise.all(
    qualities.map((q) =>
      quiet(
        sign(q.url, deps).then((url) => {
          const v = version(NAME, ask, name, { url, dub, height: q.height, note })
          // "SD" não diz a altura da imagem: fica o nome que o site dá
          return [q.height ? v : { ...v, details: [`${v.details[0]} · ${q.label}`, ...v.details.slice(1)] }]
        }),
      ),
    ),
  )
  return signed.flatMap((v) => v)
}

/** Os vídeos de um episódio ("series/kitsu:45857:2") ou filme ("movie/kitsu:11614") no DattebayoBR. */
async function streams(path: string, deps: SiteDeps = siteDeps): Promise<AddonStream[]> {
  const ask = parseAsk(path)
  if (!ask) return []
  const wanted = await deps.anime(ask.kitsuId)
  // a temporada e a anterior costumam dar na mesma busca: cada uma é pedida ao site uma vez só
  const searches = new Map<string, Promise<Entry[]>>()
  const search = (name: string) => {
    let hit = searches.get(name)
    if (!hit) {
      hit = deps.getText(`${SITE}/busca?busca=${encodeURIComponent(name)}&page=1`).then(parseSearch)
      searches.set(name, hit)
    }
    return hit
  }
  const found = await findOnSite(wanted, ask.movie, deps, {
    search,
    // o site escreve alguns filmes com "Movie" no nome ("Jujutsu Kaisen 0 Movie"): no pedido de filme, é o mesmo
    names: (e) => (ask.movie ? [e.title, e.title.replace(/\bmovie\b/gi, ' ')] : [e.title]),
  })
  if (!found) return []
  const name = wanted.titles[0] ?? found.items[0].item.title
  const lists = await Promise.all(
    found.items.map(({ item, dub }) => quiet(entryStreams(item, dub || /\/anime-dublado\//.test(item.url), ask, name, found.before, deps))),
  )
  return lists.flatMap((v) => v)
}

export const fonte: Fonte = {
  addon: embedded('dattebayobr', NAME),
  about: 'Animes dublados e legendados, até 1080p.',
  streams,
}

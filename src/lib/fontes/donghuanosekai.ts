// Fonte embutida do site Donghua no Sekai: animações chinesas legendadas em português (lá não há dublado).
// O nome principal de cada donghua é o chinês escrito em letras nossas ("Douluo Dalu"); o nome em inglês que
// o Kitsu costuma trazer ("Soul Land") fica em "Titulo Alternativo", na página do donghua. Cada temporada é
// uma página ("X - 2ª Temporada"), mas série longa fica numa página só, contada corrida (Douluo Dalu: 1 a 263).
// O vídeo é uma lista HLS de uma qualidade só, que toca sem identificação nenhuma.
import { embedded } from '../addons'
import type { AddonStream } from '../addons'
import { findOnSite, parseAsk, pickNumbered, quiet, siteDeps, titleKey, version } from './base'
import type { Ask, Fonte, SiteDeps } from './base'

const NAME = 'Donghua no Sekai'
const SITE = 'https://donghuanosekai.com'
/** qualquer página do site traz a chave da busca; esta é das menores */
const KEY_URL = `${SITE}/donghuas`
const SEARCH = `${SITE}/wp-json/site/search/`
/** quantas páginas de donghua são abertas, por pedido, só para ler os outros nomes */
const MAX_NAME_PAGES = 4
/** os players do próprio site vão do 0 a este; os de número maior são de outros sites */
const LAST_OWN_PLAYER = 3

interface Entry {
  title: string
  url: string
  /** os nomes de "Titulo Alternativo"; só depois de a página ser lida */
  others?: string[]
}

interface Item {
  url: string
  /** null no item de filme ("Episódio Filme") e no que não diz número */
  number: number | null
  /** "Episódio 240 (Parte 2)": dois itens para o mesmo número; 0 quando não reparte */
  part: number
  film: boolean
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

const ROMAN: Record<string, string> = { II: '2', III: '3', IV: '4' }

/**
 * Os nomes de um donghua para comparar com os do Kitsu: o principal e os outros.
 * - Na página de uma temporada ("X - 2ª Temporada") os outros nomes costumam vir sem a temporada
 *   ("Grandmaster of Demonic Cultivation"): valem para aquela temporada, não para a primeira.
 * - "Douluo Dalu II: Jueshi Tangmen" e "Douluo Dalu 2: Jueshi Tangmen" são o mesmo nome.
 */
function namesOf(entry: Entry, others = entry.others ?? []): string[] {
  const season = titleKey(entry.title).season
  const all = [entry.title, ...others.map((name) => (season > 1 && titleKey(name).season === 1 ? `${name} - ${season}ª Temporada` : name))]
  return [...all, ...all.map((name) => name.replace(/\b(II|III|IV)\b/g, (roman) => ROMAN[roman])).filter((name) => all.indexOf(name) < 0)]
}

/** A chave da busca guardada por quem pede as páginas: vale horas, e buscá-la custa uma página inteira. */
const keys = new WeakMap<object, Promise<string>>()

function searchKey(deps: SiteDeps, renew: boolean): Promise<string> {
  const kept = renew ? undefined : keys.get(deps)
  if (kept) return kept
  const key = deps.getText(KEY_URL).then((page) => {
    const m = /var pAPI\s*=\s*\{[^}]*"nonce"\s*:\s*"([0-9a-f]+)"/i.exec(page)
    if (!m) throw new Error('O Donghua no Sekai mudou a busca.')
    return m[1]
  })
  keys.set(deps, key)
  // página que não veio não fica guardada: o pedido seguinte tenta de novo
  key.catch(() => {
    if (keys.get(deps) === key) keys.delete(deps)
  })
  return key
}

/** Os donghuas de uma resposta da busca, na ordem do site (do mais novo). Série com atores não é anime. */
function parseSearch(body: unknown): Entry[] {
  if (!body || typeof body !== 'object' || 'error' in body) return []
  const found = body as Record<string, { title?: unknown; url?: unknown } | null>
  return Object.keys(found)
    .sort((a, b) => Number(b) - Number(a))
    .flatMap((id): Entry[] => {
      const title = typeof found[id]?.title === 'string' ? plain(found[id].title) : ''
      const url = found[id]?.url
      if (!title || typeof url !== 'string' || !/^https:\/\/donghuanosekai\.com\/[^/?#]+\/?$/.test(url)) return []
      return /\((dorama|live[ -]?action)\)/i.test(title) ? [] : [{ title, url }]
    })
}

/** Os nomes de "Titulo Alternativo" da página de um donghua (separados por vírgula). */
function parseOtherNames(page: string): string[] {
  const said = /<b>\s*T[ií]tulo Alternativo:?\s*<\/b>:?([^<]*)</i.exec(page)
  const all = said ? plain(said[1]) : ''
  // um nome pode ter vírgula: além dos pedaços, vale o texto inteiro
  return [...all.split(','), all].map((t) => t.trim()).filter((t, i, list) => t && list.indexOf(t) === i)
}

const ITEM = /^\s*<div class="item">\s*<a href="([^"]+)"[^>]*>[\s\S]*?<span class="episode">([^<]*)<\/span>[\s\S]*?<\/a>\s*<\/div>/

/**
 * Os episódios da página de um donghua: todos numa página só, do mais novo para o mais velho, colados um no
 * outro. Para no fim da lista: depois dela a página mostra episódios de outros donghuas com a mesma cara.
 */
function parseItems(page: string): Item[] {
  const start = page.indexOf('class="episode_list"')
  if (start < 0) return []
  let rest = page.slice(page.indexOf('>', start) + 1)
  const out: Item[] = []
  for (let m = ITEM.exec(rest); m; m = ITEM.exec(rest)) {
    rest = rest.slice(m[0].length)
    const label = plain(m[2])
    const said = /epis[oó]dio\s+(\d+(?:[.,]\d+)?)(?:\s*\(\s*parte\s*(\d+)\s*\))?/i.exec(label)
    if (!/^https:\/\/donghuanosekai\.com\//.test(m[1])) continue
    out.push({ url: m[1], number: said ? Number(said[1].replace(',', '.')) : null, part: said?.[2] ? Number(said[2]) : 0, film: /\bfilme\b/i.test(label) })
  }
  return out
}

/** Os itens do episódio pedido: um, ou as partes dele em ordem. Série não cai em item de filme, nem filme em episódio. */
function pickItems(items: Item[], count: number, before: number, movie: boolean): Item[] {
  if (movie) {
    const films = items.filter((i) => i.film)
    return films.length ? films : items.length === 1 ? items : []
  }
  const numbered = items.filter((i) => !i.film && i.number !== null)
  // as partes de um episódio são um número só: contadas duas vezes, empurrariam os episódios seguintes
  const numbers = numbered.map((i) => i.number as number).filter((n, i, all) => all.indexOf(n) === i)
  const hit = pickNumbered(numbers.map((number) => ({ season: null, number })), count, before, false)
  return hit ? numbered.filter((i) => i.number === hit.number).sort((a, b) => a.part - b.part) : []
}

/** Os players do próprio site na página de um episódio, na ordem deles. */
function parsePlayers(page: string): string[] {
  const out: { url: string; type: number }[] = []
  const attr = /data-video-url="([^"]+)"/g
  for (let m = attr.exec(page); m; m = attr.exec(page)) {
    const url = m[1].replace(/&amp;/g, '&')
    const type = /^https:\/\/donghuanosekai\.com\/player\?(?:[^#]*&)?type=(\d+)(?:&|$)/.exec(url)
    if (type && Number(type[1]) <= LAST_OWN_PLAYER && !out.some((p) => p.url === url)) out.push({ url, type: Number(type[1]) })
  }
  return out.sort((a, b) => a.type - b.type).map((p) => p.url)
}

/**
 * O endereço do vídeo na página de um player: vem escrito no endereço do quadro, direto (até o primeiro "&")
 * ou codificado no parâmetro "url". Player que o episódio não tem responde só uma frase.
 */
function parseVideo(page: string): string | null {
  const direct = /player-nativov2\.php\?v=(https?:\/\/[^"'&\s<>]+)/.exec(page)?.[1]
  const coded = /player-new\/\?url=([^"'&\s<>]+)/.exec(page)?.[1]
  let url = direct ?? null
  if (!url && coded) {
    try {
      url = decodeURIComponent(coded)
    } catch {
      url = null
    }
  }
  return url && /^https:\/\/[^\s"'<>]+\.(m3u8|mp4)(?:[?#][^\s"'<>]*)?$/i.test(url) ? url : null
}

/** A altura da imagem, quando o endereço diz ("…/262_1080p_e58abba9.mp4/index.m3u8"). */
function heightIn(url: string): number | undefined {
  const m = /(?:^|[^a-z0-9])(2160|1080|720|480|360)p(?:[^a-z0-9]|$)/i.exec(url)
  return m ? Number(m[1]) : undefined
}

/**
 * O vídeo de um item: o do primeiro player do site que tiver um (todos apontam para o mesmo arquivo).
 * O player só responde a quem diz que veio de uma página do site; aos outros, a mesma frase de "não tem".
 */
async function itemVideo(item: Item, deps: SiteDeps): Promise<string | null> {
  for (const player of parsePlayers(await deps.getText(item.url))) {
    // um player fora do ar não impede de tentar o seguinte
    const [video] = await quiet(deps.getText(player, { referer: item.url }).then((page) => [parseVideo(page)]))
    if (video) return video
  }
  return null
}

/** Os vídeos do episódio pedido na página de um donghua: um, ou um por parte. */
async function entryStreams(entry: Entry, page: string, ask: Ask, name: string, before: number, deps: SiteDeps): Promise<AddonStream[]> {
  const count = ask.number + before
  const items = pickItems(parseItems(page), count, before, ask.movie)
  // o site conta corrido e o pedido é da temporada: diz onde o episódio está lá
  const where = before > 0 ? `No site: ${entry.title}, episódio ${count}` : ''
  const lists = await Promise.all(
    items.map((item) =>
      quiet(
        itemVideo(item, deps).then((url) => {
          const note = [where, items.length > 1 || item.part ? `Parte ${item.part || items.indexOf(item) + 1}` : ''].filter(Boolean).join(' · ')
          return url ? [version(NAME, ask, name, { url, dub: false, height: heightIn(url), note: note || undefined })] : []
        }),
      ),
    ),
  )
  return lists.flatMap((v) => v)
}

/** Os vídeos de um episódio ("series/kitsu:13677:262") ou filme ("movie/kitsu:50000") no Donghua no Sekai. */
async function streams(path: string, deps: SiteDeps = siteDeps): Promise<AddonStream[]> {
  const ask = parseAsk(path)
  if (!ask) return []
  const wanted = await deps.anime(ask.kitsuId)

  // dentro de um pedido, cada busca e cada página é pedida ao site uma vez só
  const searches = new Map<string, Promise<Entry[]>>()
  const pages = new Map<string, Promise<string>>()
  const entries = new Map<string, Entry>()
  let nameBudget = MAX_NAME_PAGES
  const page = (url: string) => {
    let hit = pages.get(url)
    if (!hit) {
      hit = deps.getText(url)
      pages.set(url, hit)
    }
    return hit
  }
  const request = async (name: string, renew: boolean) =>
    deps.getJson(`${SEARCH}?keyword=${encodeURIComponent(name)}&type=undefined&nonce=${await searchKey(deps, renew)}`)
  const quick = async (name: string): Promise<Entry[]> => {
    let body = await request(name, false)
    // a chave vence em algumas horas: pega outra e repete uma vez
    if ((body as { error?: unknown } | null)?.error === 'no_verify_nonce') body = await request(name, true)
    // o mesmo donghua em duas buscas é o mesmo objeto: os outros nomes, lidos uma vez, valem para as duas
    return parseSearch(body).map((e) => entries.get(e.url) ?? (entries.set(e.url, e), e))
  }
  const search = async (name: string): Promise<Entry[]> => {
    let hit = searches.get(name)
    if (!hit) {
      hit = quick(name)
      searches.set(name, hit)
    }
    const found = await hit
    const base = titleKey(name).base
    if (found.some((e) => titleKey(e.title).base === base)) return found
    // nenhum resultado tem o nome procurado: o site achou pelos outros nomes, que só estão na página de cada um
    const unread = found.filter((e) => !e.others).slice(0, Math.max(0, nameBudget))
    nameBudget -= unread.length
    await Promise.all(
      unread.map(async (e) => {
        e.others = await quiet(page(e.url).then(parseOtherNames))
      }),
    )
    return found
  }

  // os nomes do Kitsu que entraram na procura: os do pedido e os das temporadas anteriores por onde ela passou
  const asked = [...wanted.titles]
  const anime = async (id: string) => {
    const prequel = await deps.anime(id)
    asked.push(...prequel.titles)
    return prequel
  }
  const found = await findOnSite(wanted, ask.movie, { anime }, { search, names: (e) => namesOf(e) })
  if (!found) return []
  // os outros nomes são texto livre, e uma página pode só citar o nome de outra (um especial cita a série):
  // quem tem o nome pedido como nome principal é o donghua; só pelos outros nomes, tem de ser uma página só
  const keys = asked.map(titleKey).filter((k) => k.base)
  const byMain = found.items.filter(({ item }) => namesOf(item, []).some((n) => keys.some((k) => k.base === titleKey(n).base && k.season === titleKey(n).season)))
  const items = byMain.length ? byMain : found.items.length === 1 ? found.items : []
  if (!items.length) return []
  const name = wanted.titles[0] ?? items[0].item.title
  const lists = await Promise.all(items.map(({ item }) => quiet(page(item.url).then((text) => entryStreams(item, text, ask, name, found.before, deps)))))
  const seen = new Set<string>()
  return lists.flatMap((v) => v).filter((v) => !!v.url && !seen.has(v.url) && !!seen.add(v.url))
}

export const fonte: Fonte = {
  addon: embedded('donghuanosekai', NAME),
  about: 'Animações chinesas legendadas, até 1080p.',
  streams,
}

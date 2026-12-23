// Leitura das páginas do seu site: acha os vídeos e torrents e entende, pelos textos em volta, de
// que anime, temporada e episódio são e se é dublado. Só funções puras, para testar sem rede.
import { decodeEntities } from '../erai-addon/parse.ts'

/** O que um texto diz: "Naruto 2ª Temporada Episódio 5" → naruto, 2, 5 */
export interface Said {
  /** nome limpo, em minúsculas e sem acentos; vazio se o texto não traz nome */
  name: string
  season: number | null
  episode: number | null
  /** último episódio de um pacote ("01 a 12") */
  end?: number
  year?: number
  /** "1ª a 5ª Temporada" */
  seasons?: [number, number]
  /** o nome vem antes de "Episódio 5" ou "2ª Temporada": é com certeza o nome do anime */
  sure: boolean
  /** diz com todas as letras que é um episódio ("Episódio 5", "T1E5"), não só um número */
  marked: boolean
  /** "O Filme" */
  film?: boolean
  /** "Completo", "Todos os episódios": é a série inteira */
  whole?: boolean
}

export interface Media {
  link: string
  kind: 'video' | 'torrent'
  /** o título da página */
  heading: string
  /** textos que falam deste vídeo, do mais próximo dele ao mais geral (o título da página) */
  texts: string[]
  /** o mesmo, para saber se é dublado */
  dubTexts: string[]
}

export interface Page {
  media: Media[]
  /** players embutidos (iframes) */
  frames: { url: string; heading: string; texts: string[]; dubTexts: string[] }[]
  /** endereços para onde a página aponta */
  links: string[]
  portuguese: boolean
}

export interface Video {
  link: string
  kind: 'video' | 'torrent'
  /** página em que ele aparece */
  page: string
  title: string
  names: string[]
  season: number | null
  episode: number | null
  end?: number
  seasons?: [number, number]
  year?: number
  film?: boolean
  whole?: boolean
  /** null: o site não diz */
  dubbed: boolean | null
}

const plain = (text: string) =>
  text
    .replace(/(\d)\s*×\s*(?=\d)/g, '$1x')
    .replace(/×/g, ' x ')
    .replace(/(\d)°/g, '$1o')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/['’`]/g, '')

/** Palavras que falam do arquivo ou do site, não do nome. */
const NOISE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[
    'dublad[oa]s? e legendad[oa]s?|legendad[oa]s? e dublad[oa]s?|dublad[oa]s?|legendad[oa]s?|dub|leg|nacional',
    '(?:dual|multi)[- ]?audio|pt[- ]?br|audio|portugues|legendas?',
    'todos os episodios|episodios completos|complet[oa]s?|(?:online )?gratis|online|assistir|assista|ver|baixar|download|torrent|magnet|via',
    '(?:em )?(?:full ?hd|fhd|uhd|hd|sd|4k)|\\d{3,4}p|web[- ]?(?:dl|rip)|blu-?ray|b[dr]rip|dvd(?:rip)?|hdtv|remux|[xh][. ]?26[45]|hevc|avc|av1|aac|10bits?',
    'mp4|mkv|m3u8|webm|avi|(?:opcao|player|servidor|server|link|mirror) ?\\d*',
  ].join('|')})(?![\\p{L}\\p{N}])`,
  'gu',
)
const LOOSE = /^(?:(?:e|em|o|a|ao|do|da|no|na|de|por|para|-|~)(?: |$))+|(?:(?:^| )(?:e|em|ao|do|da|no|na|de|por|para|-|~))+$/g
const ORDINALS = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'setima', 'oitava', 'nona']

const tidy = (text: string) =>
  text
    .replace(/[^\p{L}\p{N}~-]+/gu, ' ')
    .replace(NOISE, ' ')
    .replace(/[~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LOOSE, '')
    .trim()

/** Palavras de rótulo e de frase, que não são nome de nada: "Lista de", "Clique aqui para". */
const LABEL_WORDS = new Set(
  'versao versoes lista ultimos ultimas novos todos os as o a de do da em no na e para com video videos episodio episodios link links opcao opcoes players idioma formato temporada temporadas'.split(' '),
)
const SENTENCE = /\b(?:clique|aqui|veja|confira|em breve|proximo|anterior|voce)\b/
const isLabel = (name: string) => SENTENCE.test(name) || name.split(' ').every((w) => LABEL_WORDS.has(w))

/** Para comparar nomes: "Spy×Family", "SPY x FAMILY" e "spy-x-family" dão no mesmo. */
export const nameKey = (name: string) => name.replace(/ /g, '')

/** Datas, tamanhos e durações: números que não são de episódio. */
const NOT_EPISODE =
  /\b\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)\d\d\b|\b(?:19|20)\d\d[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d+(?:[.,]\d+)? ?(?:[kmgt]i?b|min(?:utos?)?|fps|kbps)\b/g
const isYear = (n: number) => n >= 1900 && n < 2100

export function readText(raw: string): Said {
  let t = plain(raw).replace(new RegExp(`\\b(${ORDINALS.join('|')}) temporada\\b`, 'g'), (_, o: string) => `${ORDINALS.indexOf(o) + 1}a temporada`)
  const said: Said = { name: '', season: null, episode: null, sure: false, marked: false }
  // o texto inteiro é um número: "05"
  const alone = t.match(/^[^\p{L}\d]*(\d{1,4})[^\p{L}\d]*$/u)
  if (alone) return { ...said, episode: Number(alone[1]) }

  if (/\b(?:todos os episodios|episodios completos|(?<!filme )complet[oa]s?)\b/.test(t)) said.whole = true
  t = t.replace(NOT_EPISODE, ' ').replace(/\btodos os episodios\b|\b\d+ episodios\b/g, ' ')

  const year = t.match(/[([](?:[^)\]]*\s)?((?:19|20)\d\d)[)\]]/)
  if (year) said.year = Number(year[1])
  // grupo, qualidade e ano entre colchetes ou parênteses não fazem parte do nome; o episódio, sim
  t = t.replace(/\[[^\]]*\]|\([^)]*\)/g, (block) => (/\b(?:ep\w*|temporadas?|season|part[e]?)\b|\b[st]\d/.test(block) ? ` ${block.slice(1, -1)} ` : ' '))
  t = t.replace(/[_.](?!\d)|(?<!\d)\./g, ' ').replace(/_/g, ' ')

  // "Season 3 Part 2" recomeça do episódio 1: a parte precisa ficar no nome
  let part = ''
  t = t.replace(/\b(?:parte?|cour)[ -]?(\d)\b/g, (_, n: string) => ((part = ` part ${n}`), ' '))

  let start = Infinity
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = t.match(re)
    if (m) start = Math.min(start, m.index!)
    return m
  }

  let m = take(/\b[st](\d{1,2})[ .:-]{0,3}ep?[ .]?(\d{1,4})(?:-e?(\d{1,4}))?\b/) ?? take(/\b(\d{1,2})x(\d{1,4})\b/)
  if (m) {
    said.season = Number(m[1])
    said.episode = Number(m[2])
    if (Number(m[3]) > said.episode) said.end = Number(m[3])
  } else {
    m =
      take(/\b(?:episodios?|episodes?|epis|eps?|capitulos?|cap)[ .:#-]*(\d{1,4})(?:-| *~ *| +(?:a|ao|ate) +)(\d{1,4})(?![.,]\d)\b/) ??
      take(/\b(?:episodio|episode|epis|ep|capitulo|cap)[ .:#-]*(\d{1,4})(?![.,]\d)\b/) ??
      take(/\b(\d{1,4})[oa] (?:episodio|ep|capitulo)\b/) ??
      take(/\be(\d{2,4})\b/)
    if (m) {
      said.episode = Number(m[1])
      if (Number(m[2]) > said.episode) said.end = Number(m[2])
    }
    // o número do episódio não é o da temporada: "Episódio 1 - 2ª Temporada"
    if (m) t = t.slice(0, m.index) + ' | '.padEnd(m[0].length) + t.slice(m.index! + m[0].length)
    const range =
      take(/\b(\d{1,2})[ao]? *(?:a|ate|e|-|~) *(\d{1,2})[ao]? *temporadas?\b/) ?? take(/\btemporadas? *(\d{1,2})[ao]? *(?:a|ate|e|-|~) *(\d{1,2})\b(?! *ep)/)
    const s = range
      ? null
      : take(/\b(\d{1,2})(?:a|o|st|nd|rd|th) *(?:temporada|temp|season)\b/) ??
        take(/\b(?:temporada|temp|season)[ :-]*(\d{1,2})\b/) ??
        take(/\b(\d{1,2}) (?:temporada|temp|season)\b/) ??
        take(/\b[st](\d{1,2})\b/)
    if (range) said.seasons = [Number(range[1]), Number(range[2])]
    if (s) said.season = Number(s[1])
  }
  const certain = start !== Infinity
  // "Episódios: 220" é o total, e "Lista de Episódios" não traz o nome do anime
  take(/\b(?:episodios|episodes|eps|capitulos)\b/)
  said.marked = said.episode !== null

  if (said.episode === null) {
    // "Nome - 01 ~ 12", "Nome - 05": sem a palavra "episódio"
    const range = t.match(/(?<![\d.])(\d{1,3}) ?[-~] ?(\d{2,3})(?![\d.p])/)
    const dash = t.match(/ [-–—] (\d{1,4})(?:v\d)?(?= |$)/)
    if (range && Number(range[2]) > Number(range[1])) {
      said.episode = Number(range[1])
      said.end = Number(range[2])
      start = Math.min(start, range.index!)
    } else if (dash) {
      if (isYear(Number(dash[1]))) said.year ??= Number(dash[1])
      else said.episode = Number(dash[1])
      start = Math.min(start, dash.index!)
    }
  }

  let before = tidy(start === Infinity ? t : t.slice(0, start))
  if (isLabel(before)) before = ''
  // "Naruto - O Filme", "Your Name Filme Completo"; em "Filme 2" o número é do nome
  const film = before.replace(/^filme (?!\d)|(?: o)? filme$/g, '')
  if (film !== before) {
    said.film = true
    before = film
  }
  said.name = before ? before + part : ''
  said.sure = before !== '' && (certain || said.episode !== null)
  return said
}

const DUB = /(?<!\p{L})(?:dublad[oa]s?|dublagem|nacional)(?!\p{L})/iu
const DUB_SHORT = /(?<!\p{L})(?:dual|multi)[- ]?[aá]udio(?!\p{L})|(?<!\p{L})dub(?:bed)?(?!\p{L})/iu
const SUB = /(?<!\p{L})(?:legendad[oa]s?|leg)(?!\p{L})/iu
const PT_MARK = /(?<![a-z])pt-?br(?![a-z])|portugu[eê]s|🇧🇷/i

/** true = dublado, false = legendado, null = não diz (ou diz os dois). */
export function readDub(text: string, portuguese: boolean): boolean | null {
  // "áudio em inglês" num site brasileiro não é o caso comum: "dual áudio" lá inclui o português
  const dub = DUB.test(text) || (DUB_SHORT.test(text) && (portuguese || PT_MARK.test(text)))
  const sub = SUB.test(text)
  return dub === sub ? null : dub
}

const VIDEO_PATH = /\.(?:mp4|m3u8|mkv|webm)$/i
const TORRENT_PATH = /\.torrent$/i
const VIDEO_IN_TEXT = /https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8|mkv|webm)(?:\?[^\s"'<>\\]*)?(?=["'\s<>\\]|$)/gi
/** num script, o endereço pode vir sem o site: file: "/videos/5.mp4" */
const VIDEO_IN_QUOTES = /(["'])((?:https?:)?\/{0,2}[^\s"'<>\\:]+(?::\d+)?[^\s"'<>\\:]*?\.(?:mp4|m3u8|mkv|webm)(?:\?[^\s"'<>\\]*)?)\1/gi

function resolve(value: string, base: string): URL | null {
  try {
    const url = new URL(value.trim(), base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

const bare = (host: string) => host.replace(/^www\./i, '').toLowerCase()
/** Mesmo site, contando os subdomínios: "player.meusite.com" é de "meusite.com". */
export const sameSite = (url: URL, site: URL) => bare(url.host) === bare(site.host) || url.hostname.toLowerCase().endsWith(`.${bare(site.hostname)}`)
/** iframes que nunca são o player do episódio */
const NOT_PLAYER =
  /(?:^|\.)(?:youtube(?:-nocookie)?\.com|facebook\.com|google\.com|googletagmanager\.com|googlesyndication\.com|doubleclick\.net|disqus\.com|twitter\.com|x\.com|discord\.com)$/i

const unescapeUri = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** Vídeos e torrents num valor de atributo: o próprio endereço, ou um dentro dele ("player?url=…mp4"). */
function mediaIn(value: string, base: string): { link: string; kind: Media['kind'] }[] {
  if (/^\s*magnet:\?/i.test(value)) return [{ link: value.trim(), kind: 'torrent' }]
  if (!/\.(?:mp4|m3u8|mkv|webm|torrent)/i.test(value)) return []
  const url = resolve(value, base)
  if (url && TORRENT_PATH.test(url.pathname)) return [{ link: url.href, kind: 'torrent' }]
  if (url && VIDEO_PATH.test(url.pathname)) return [{ link: url.href, kind: 'video' }]
  return (unescapeUri(value).match(VIDEO_IN_TEXT) ?? []).map((link) => ({ link, kind: 'video' as const }))
}

function attributes(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of text.matchAll(/([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] ??= decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

const textOf = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

/** Tira o nome do site do fim do título: "Naruto Dublado - Meu Site" */
function pageTitles(html: string, url: URL, metas: Record<string, string>, h1s: string[]): string[] {
  const host = url.hostname.replace(/[^a-z0-9]/gi, '').toLowerCase()
  const siteName = nameKey(tidy(plain(metas['og:site_name'] ?? '')))
  const isSite = (text: string) => {
    const key = plain(text).replace(/[^\p{L}\p{N}]/gu, '')
    return key.length > 2 && (key === siteName || host.includes(key))
  }
  const raw = [
    ...h1s,
    metas['og:title'] ?? '',
    textOf(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
  ]
  const titles = raw.map((title) => {
    const parts = title.split(/(\s+[|»•·–—-]\s+)/)
    while (parts.length > 1 && isSite(parts.at(-1)!)) parts.splice(-2)
    return parts.join('').trim()
  })
  return [...new Set(titles.filter((t) => t && !isSite(t)))]
}

/** Textos mais longos que isto são frases, não rótulos. */
const LABEL_MAX = 80
/** Rótulos cujo texto vem dentro da própria etiqueta. */
const HOLDERS = new Set(['a', 'button', 'option'])
const DUB_ID = /(?:^|[\s_-])(dublado|dub|legendado|leg)(?=$|[\s_-])/i

export function parsePage(source: string, address: string): Page {
  const url = new URL(address)
  const html = source.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  const metas: Record<string, string> = {}
  for (const m of html.matchAll(/<meta\b([^>]*)>/gi)) {
    const a = attributes(m[1])
    const key = a.property ?? a.name
    if (key && a.content) metas[key.toLowerCase()] ??= a.content
  }
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => textOf(m[1]))
  const single = (text: string) => {
    const said = readText(text)
    return said.marked && said.end === undefined ? said.episode : null
  }
  // numa página de episódio, é o título que manda no número: em volta só há anteriores, próximos e
  // relacionados. Com um h1 para cada episódio, é uma lista
  const inH1 = new Set(h1s.map(single).filter((n) => n !== null))
  const inTitle = pageTitles(html, url, metas, []).map(single).find((n) => n !== null)
  const isEpisode = inTitle !== undefined ? inH1.size === 0 || inH1.has(inTitle!) : inH1.size === 1
  const titles = pageTitles(html, url, metas, isEpisode ? h1s.slice(0, 2) : h1s.filter((t) => single(t) === null).slice(0, 2))
  const lang = html.match(/<html\b[^>]*\blang\s*=\s*["']?([\w-]+)/i)?.[1] ?? metas['og:locale'] ?? ''
  const path = unescapeUri(url.pathname)
  const slug = (path.split('/').filter(Boolean).at(-1) ?? '').replace(/\.\w{2,5}$/, '').replace(/[-_]+/g, ' ')
  // "/naruto/temporada-2/episodio-5"
  const folders = path.split('/').slice(0, -1).map((f) => f.replace(/[-_]+/g, ' ')).filter((f) => readText(f).season !== null)
  const general = [...titles, slug, ...folders].filter(Boolean)
  const ownNames = new Set([...titles, slug].map((t) => nameKey(readText(t).name)))
  /** o texto fala deste anime, ou não cita nenhum ("Dublado", "Episódio 5") */
  const isOwn = (text: string) => {
    const { name } = readText(text)
    return !name || /^\d+$/.test(name) || ownNames.has(nameKey(name))
  }
  const generalDub = [...titles, path.replace(/[-_/]+/g, ' ')]

  const links = new Set<string>()
  for (const m of html.matchAll(/<a\b((?:"[^"]*"|'[^']*'|[^'"<>])*)>/gi)) {
    const to = resolve(attributes(m[1]).href || '#', address)
    if (to) links.add(to.href)
  }

  type Found = { link: string; kind: Media['kind'] }
  const media = new Map<string, Media>()
  const frames = new Map<string, Page['frames'][number]>()
  // títulos abertos agora, por nível: h2 "Dublado" > h3 "Episódio 1"
  const headings: { level: number; text: string }[] = []
  let nearEpisode = ''
  let nearDub = ''
  // caixas abertas (div, li…). panel: <div id="dublado">, que vale até a div fechar; waiting: players
  // sem episódio, cuja legenda pode vir embaixo
  const boxes: { tag: string; panel: string; hasMedia: boolean; waiting: string[][] }[] = []
  let nearBox: (typeof boxes)[number] | undefined
  // tabela com uma coluna para cada áudio
  let table: { columns: string[]; all: string; row: string[]; column: number; hasMedia: boolean } | null = null
  // abas "Legendado | Dublado" em cima dos players: o 1º nome é do 1º player
  let tabs: { labels: string[]; players: { dubs: string[][]; own: boolean }[]; used: boolean } = { labels: [], players: [], used: false }
  // <video> com vários <source>: é um player só
  let videoTag: string[][] | null = null

  const isBare = (text: string) => {
    const said = readText(text)
    return said.episode !== null && !said.marked
  }
  const context = (label: string, inScript = false) => {
    const deep = inScript ? [] : headings.map((h) => h.text).reverse()
    const panel = boxes.findLast((b) => b.panel)?.panel ?? ''
    // "2ª Temporada" em cima do player completa o título; "Bleach Episódio 12" é outra página
    const seasons = deep.filter((h) => readText(h).season !== null && !readText(h).name && readText(h).episode === null)
    const cell = table && !inScript ? [table.columns[table.column] ?? '', table.all] : []
    return {
      heading: general[0] ?? '',
      texts: [isEpisode && isBare(label) ? '' : label, ...(inScript ? [] : isEpisode ? seasons : [nearEpisode, ...deep]), ...general].filter(Boolean),
      dubTexts: [label, ...cell, inScript ? '' : nearDub, panel, ...(isEpisode ? deep.filter(isOwn) : deep), ...generalDub].filter(Boolean),
    }
  }
  /** player: conta para as abas; script: o lugar dele na página não diz nada */
  const add = (found: Found[], label: string, from: 'player' | 'link' | 'script') => {
    const dubs: string[][] = []
    if (found.length && from !== 'script') tabs.used = true
    if (found.length) for (const b of boxes) b.hasMedia = true
    for (const f of found) {
      if (table) table.hasMedia = true
      if (media.has(f.link)) continue
      const c = context(label, from === 'script')
      const params = f.kind === 'torrent' && /^magnet:/i.test(f.link) ? new URLSearchParams(f.link.slice(f.link.indexOf('?') + 1)) : null
      let file = params ? params.get('dn') ?? '' : unescapeUri(new URL(f.link).pathname.split('/').at(-1)!)
      // "720.mp4" e "1234.mp4" não são episódios; "05.mp4" é
      if (f.kind === 'video') {
        file = file.replace(VIDEO_PATH, '')
        if (/^\d+$/.test(file) && !/^0\d{1,2}$/.test(file)) file = ''
      }
      // o nome do torrent é confiável; o do arquivo de vídeo só vale se nada mais disser
      const at = f.kind === 'torrent' ? (label ? 1 : 0) : c.texts.length
      if (file) c.texts.splice(at, 0, file)
      if (file) c.dubTexts.splice(label ? 1 : 0, 0, file)
      dubs.push(c.dubTexts)
      if (from === 'player' && !nearEpisode) boxes.at(-1)?.waiting.push(c.texts)
      media.set(f.link, { ...f, ...c })
    }
    if (!dubs.length || from !== 'player') return
    if (videoTag) videoTag.push(...dubs)
    else tabs.players.push({ dubs, own: true })
  }
  const closeTabs = () => {
    // só dá para ligar aba e player se há um de cada; senão, fica sem saber
    // (um iframe de outro site no meio dos nossos deve ser propaganda)
    const mixed = new Set(tabs.players.map((p) => p.own)).size > 1
    if (!mixed && tabs.labels.length === tabs.players.length) tabs.players.forEach((p, i) => p.dubs.forEach((d) => d.unshift(tabs.labels[i])))
    tabs = { labels: [], players: [], used: false }
  }
  const noteDub = (label: string) => {
    // "Em breve a versão dublada!" e "Bleach Dublado" não falam deste vídeo
    if (readDub(label, true) === null || (isEpisode ? !isOwn(label) : SENTENCE.test(plain(label)))) return
    if (table) {
      if (table.column >= 0) table.row[table.column] = label
      nearDub = label
      return
    }
    if (tabs.used) closeTabs()
    tabs.labels.push(label)
    // dois áudios anunciados seguidos: o último não vale para todos
    const kinds = new Set(tabs.labels.map((l) => readDub(l, true)))
    nearDub = kinds.size > 1 ? '' : label
  }

  // menus, rodapé e barras laterais falam de outros animes
  const body = html.replace(/<(title|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ')
  let heading: { level: number; text: string; other: boolean } | null = null
  let holder: { tag: string; text: string; found: Found[]; label: string; away: boolean } | null = null
  const metaMedia: Found[] = []
  const closeHolder = () => {
    if (!holder) return
    const { text, found, label, away } = holder
    holder = null
    const said = [text, label].map((x) => x.replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''
    if (found.length) add(found, said, 'link')
    else if (!away && said.length <= LABEL_MAX && !heading) noteDub(said)
  }
  const TOKENS = /<script\b[^>]*>([\s\S]*?)<\/script>|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'"<>])*)>|([^<]+)/gi
  for (const [, script, closing, tagName, attrText, rawText] of body.matchAll(TOKENS)) {
    if (script !== undefined) {
      const code = script.replace(/\\u0026/gi, '&').replace(/\\\//g, '/')
      const inQuotes = [...code.matchAll(VIDEO_IN_QUOTES)].flatMap((m) => resolve(m[2], address)?.href ?? [])
      add(
        [
          ...[...new Set([...(code.match(VIDEO_IN_TEXT) ?? []), ...inQuotes])].map((link) => ({ link, kind: 'video' as const })),
          ...(code.match(/magnet:\?[^\s"'<>\\]+/gi) ?? []).map((link) => ({ link: decodeEntities(link), kind: 'torrent' as const })),
        ],
        '',
        'script',
      )
      continue
    }
    if (rawText !== undefined) {
      const text = decodeEntities(rawText)
      if (heading) heading.text += text
      if (holder) holder.text += text
      const label = text.replace(/\s+/g, ' ').trim()
      if (heading || holder || !label || label.length > LABEL_MAX) continue
      const said = readText(label)
      if (said.episode !== null && (said.marked || said.name)) {
        const box = boxes.at(-1)
        if (box?.waiting.length) for (const texts of box.waiting.splice(0)) texts.unshift(label)
        else {
          nearEpisode = label
          nearBox = box
        }
      }
      noteDub(label)
      continue
    }
    const tag = tagName.toLowerCase()
    const level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : 0
    const isBox = /^(?:div|section|article|li|figure)$/.test(tag)
    if (closing) {
      if (holder?.tag === tag) closeHolder()
      if (tag === 'video' && videoTag) {
        if (videoTag.length) tabs.players.push({ dubs: videoTag, own: true })
        videoTag = null
      }
      const at = isBox ? boxes.findLastIndex((b) => b.tag === tag) : -1
      if (at >= 0) {
        // o rótulo de dentro da caixa vale para o vídeo dela, não para o da próxima
        if (nearBox?.hasMedia && boxes.indexOf(nearBox) >= at) nearEpisode = ''
        const waiting = boxes.slice(at).flatMap((b) => b.waiting)
        boxes.length = at
        boxes.at(-1)?.waiting.push(...waiting)
      }
      if (tag === 'table') table = null
      if (tag === 'tr' && table) {
        const labels = table.row.filter(Boolean)
        // linha sem vídeo é cabeçalho: das colunas ou, se tem uma célula só, das linhas de baixo
        if (labels.length && !table.hasMedia) {
          if (table.column === 0) table.all = labels[0]
          else table.columns = table.row
        }
        nearDub = ''
        table.column = -1
      }
      if (level && heading) {
        const text = heading.text.replace(/\s+/g, ' ').trim()
        // um título que é link fala da página para onde leva
        if (!heading.other) {
          while (headings.length && headings.at(-1)!.level >= level) headings.pop()
          if (text) headings.push({ level, text })
          closeTabs()
          nearEpisode = nearDub = ''
        }
        heading = null
      }
      continue
    }
    const attrs = attributes(attrText)
    if (level) heading = { level, text: '', other: !!holder?.away }
    if (tag === 'video' && !/\/\s*$/.test(attrText)) videoTag = []
    if (tag === 'table') table = { columns: [], all: nearDub, row: [], column: -1, hasMedia: false }
    if (tag === 'tr' && table) Object.assign(table, { row: [], column: -1, hasMedia: false })
    if (tag === 'tr') nearDub = ''
    if ((tag === 'td' || tag === 'th') && table) table.column++
    // painel de uma aba: <div id="dublado">
    const panel = (tag === 'div' || tag === 'section') && `${attrs.id ?? ''} ${attrs.class ?? ''}`.match(DUB_ID)?.[1].toLowerCase()
    if (isBox) boxes.push({ tag, panel: panel ? (panel.startsWith('d') ? 'Dublado' : 'Legendado') : '', hasMedia: false, waiting: [] })

    if (tag === 'iframe') {
      const src = attrs.src && !/^about:/i.test(attrs.src) ? attrs.src : attrs['data-src'] ?? attrs['data-lazy-src'] ?? ''
      const inside = mediaIn(src, address)
      if (inside.length) add(inside, attrs.title ?? '', 'player')
      else {
        const to = src && resolve(src, address)
        if (to && !frames.has(to.href) && !NOT_PLAYER.test(to.hostname)) {
          const c = context('')
          frames.set(to.href, { url: to.href, ...c })
          for (const b of boxes) b.hasMedia = true
          if (!nearEpisode) boxes.at(-1)?.waiting.push(c.texts)
          tabs.used = true
          tabs.players.push({ dubs: [c.dubTexts], own: sameSite(to, url) })
        }
      }
      continue
    }
    const found = Object.values(attrs).flatMap((v) => mediaIn(v, address))
    const label = attrs.title ?? attrs['aria-label'] ?? attrs['data-title'] ?? attrs.label ?? ''
    if (HOLDERS.has(tag)) {
      closeHolder()
      const away = tag === 'a' && !found.length && !!attrs.href && !/^(?:#|javascript:)/i.test(attrs.href)
      if (heading && away) heading.other = true
      holder = { tag, text: '', found, label, away }
    } else if (tag === 'meta') metaMedia.push(...found)
    else if (found.length && tag !== 'link') add(found, label, 'player')
  }
  closeHolder()
  closeTabs()
  // por último: se o vídeo também está no player, vale o rótulo de lá
  add(metaMedia, '', 'script')

  return { media: [...media.values()], frames: [...frames.values()], links: [...links], portuguese: /^pt/i.test(lang) }
}

const QUALITY = /\b(?:2160p|1080p|720p|480p|360p|4k)\b|\b(?:full ?hd|fhd)\b/gi
const CODEC = /\b(?:x265|hevc|h\.?265|x264|h\.?264|av1)\b/i
const SEASON_RANGE = /\(?\b\d{1,2}\s*[ªºao°]?\s*(?:a|à|até|e|-|~)\s*\d{1,2}\s*[ªºao°]?\s*temporadas?\b\)?/giu
const qualities = (text: string) => [...new Set((text.match(QUALITY) ?? []).map((q) => (/^f/i.test(q) ? '1080p' : q.toLowerCase())))]

/** Junta o que os textos dizem: vale o mais próximo do vídeo que souber responder. */
export function toVideo(m: Media, page: string, portuguese: boolean): Video {
  const video: Video = { link: m.link, kind: m.kind, page, title: '', names: [], season: null, episode: null, dubbed: null }
  let named = false
  for (const text of m.texts) {
    const said = readText(text)
    if (video.episode === null && said.episode !== null) {
      video.episode = said.episode
      if (said.end !== undefined) video.end = said.end
    }
    if (said.whole) video.whole = true
    // depois do nome certo, o resto fala do site ou de outro anime; só a temporada ainda pode faltar
    if (named) {
      const same = !said.name || video.names.some((n) => nameKey(n) === nameKey(said.name))
      if (same && (said.episode === null || said.episode === video.episode)) video.season ??= said.season
      continue
    }
    video.season ??= said.season
    video.year ??= said.year
    video.seasons ??= said.seasons
    if (said.film) video.film = true
    if (!said.name) continue
    if (!video.names.includes(said.name)) video.names.push(said.name)
    if (said.sure) {
      named = true
      video.title = text
    }
  }
  // sem um nome certo, o título da página: o rótulo do botão costuma ser "Clique aqui"
  if (!named) video.title = m.heading
  for (const text of m.dubTexts) if ((video.dubbed = readDub(text, portuguese)) !== null) break
  // a qualidade também é a do texto mais próximo; o título da página costuma listar todas
  const quality = [...m.texts, m.link].map(qualities).find((q) => q.length === 1)?.[0]
  const codec = m.kind === 'torrent' && m.texts.map((t) => t.match(CODEC)?.[0]).find(Boolean)
  const title = (video.title || page)
    .replace(QUALITY, ' ')
    .replace(SEASON_RANGE, (range) => (readText(video.title).seasons ? ' ' : range))
    .replace(/\s+(?:[|/,+-]\s+)+(?=[|/,+-]|$)/g, ' ')
    .replace(/[\s|/,+-]+$/, '')
  const said = readText(title)
  const extra = [
    said.season === null && video.season !== null && `${video.season}ª Temporada`,
    said.episode === null && video.episode !== null && `Episódio ${video.episode}${video.end ? ` a ${video.end}` : ''}`,
    quality,
    codec && !CODEC.test(title) && codec,
  ].filter(Boolean)
  video.title = [title, ...extra].join(' ').replace(/\s+/g, ' ').trim()
  return video
}

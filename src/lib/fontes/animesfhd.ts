// Fonte embutida do site AnimesFHD: animes dublados e legendados em português. O site responde em JSON.
// As temporadas ficam juntas na série do primeiro anime e os episódios são contados corridos (o 2 da 2ª de
// Jujutsu Kaisen é o 26 lá), como no Anime Fire. A exceção é a série que o site reparte em "Temporada 1, 2…",
// cada uma contada do 1 (One Piece tem 23): a lista de versões diz quantos episódios cada uma tem.
// O dublado é outra série, alcançada pela mesma lista de versões.
import { embedded } from '../addons'
import type { AddonStream } from '../addons'
import { findOnSite, parseAsk, quiet, siteDeps, titleKey, version } from './base'
import type { Fonte, SiteDeps } from './base'

const NAME = 'AnimesFHD'
const SITE = 'https://animesfhd.net'
const API = `${SITE}/api`
/** quantos episódios vêm em cada pedido da lista de uma série */
const PER_PAGE = 200

interface Series {
  id: string
  title: string
  /** o nome principal e os outros (português, inglês, japonês) */
  names: string[]
}

/** Uma temporada num áudio: no site, uma série com número próprio. */
interface SiteVersion {
  seriesId: string
  title: string
  season: number
  part: number
  /** "Temporada 2" */
  label: string
  audio: string
  count: number
  /** o mesmo episódio nesta versão (só na resposta de um episódio) */
  episodeId: string | null
}

type Json = Record<string, unknown>

const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {})
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : [])
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * Um número do site como texto. Os números de lá são enormes; um que passasse do que o JavaScript guarda
 * sem arredondar apontaria para outra série, então fica de fora.
 */
function idOf(v: unknown): string | null {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? String(v) : null
  return typeof v === 'string' && /^\d+$/.test(v) ? v : null
}

function parseSeries(body: unknown, movie: boolean): Series[] {
  return list(obj(body).series).flatMap((s): Series[] => {
    const id = idOf(s.id)
    const title = str(s.title)
    // filme e série de mesmo nome são coisas diferentes; e anunciado sem episódio não tem o que tocar
    if (!id || !title || (s.category === 'filme') !== movie || s.episode_count === 0) return []
    const others = str(s.alt_titles).split('\n').map((t) => t.trim())
    return [{ id, title, names: [title, ...others].filter((t, i, all) => t && all.indexOf(t) === i) }]
  })
}

function parseVersions(body: unknown): SiteVersion[] {
  return list(obj(body).versions).flatMap((v): SiteVersion[] => {
    const seriesId = idOf(v.series_id)
    const audio = str(v.audio)
    if (!seriesId || !audio || typeof v.episode_count !== 'number') return []
    const season = typeof v.season === 'number' ? v.season : 1
    return [
      {
        seriesId,
        title: str(v.title),
        season,
        part: typeof v.part === 'number' ? v.part : 0,
        label: str(v.season_label) || `Temporada ${season}`,
        audio,
        count: v.episode_count,
        episodeId: idOf(v.episode_id),
      },
    ]
  })
}

/**
 * Onde cai o episódio de número corrido `count`, andando pelas temporadas do site: em One Piece o 1000 é o
 * episódio 109 da temporada 21. Série de uma temporada só: o próprio número.
 */
function locate(seasons: SiteVersion[], count: number): { target: SiteVersion; n: number } | null {
  let n = count
  for (const target of seasons) {
    if (n <= target.count) return n >= 1 ? { target, n } : null
    n -= target.count
  }
  return null
}

/** O número, no site, do episódio de número `n` de uma série (a lista vem do 1 em diante, em páginas). */
function episodeId(body: unknown, n: number): string | null {
  return idOf(list(obj(body).episodes).find((e) => e.episode_number === n)?.id)
}

/**
 * O endereço que o player recebe, por tipo de vídeo do site; null no tipo que a fonte não conhece.
 * - s6 (lista HLS) e s5 (redireciona para o arquivo): o endereço como o site dá.
 * - s3 (vídeo guardado no Blogger): a lista responde "use o reserva" na maior parte das vezes, e o próprio
 *   player do site passa para ele; vai direto o reserva ("alt=1"), que redireciona para o arquivo.
 */
function playable(kind: unknown, url: string): string | null {
  if ((kind === 's5' || kind === 's6') && url.indexOf(`/api/v/${kind}?`) === 0) return SITE + url
  const blogger = kind === 's3' ? /^\/api\/v\/s3\?source=(\d+)(?:&|$)/.exec(url) : null
  return blogger ? `${API}/v/s3?source=${blogger[1]}&alt=1` : null
}

/**
 * Os vídeos de um episódio que o player do próprio site toca. Não são pedidos aqui (seria baixar o vídeo),
 * e vão sem identificação: o site recusa quem se apresenta como "ViStream" e aceita o player como ele é.
 */
function parseSources(body: unknown, fallbackDub: boolean): { url: string; dub: boolean }[] {
  return list(obj(body).sources).flatMap((s) => {
    const url = s.native_video === true ? playable(s.media_kind, str(s.url)) : null
    return url ? [{ url, dub: s.audio === 'dublado' ? true : s.audio === 'legendado' ? false : fallbackDub }] : []
  })
}

/**
 * A resposta de um episódio é mesmo o episódio pedido? O site diz o número dele na série e que episódio ele é
 * no MyAnimeList, que reparte as temporadas como o Kitsu. Se a conta corrida caiu em outro (um especial
 * contado a mais, uma temporada a menos), melhor nada do que o episódio errado.
 */
function isAsked(body: unknown, n: number, asked: number): boolean {
  const episode = obj(obj(body).episode)
  const mal = obj(episode.mal).episode
  return (typeof episode.episode_number !== 'number' || episode.episode_number === n) && (typeof mal !== 'number' || mal === asked)
}

/** Os vídeos de um episódio ("series/kitsu:45857:2") ou filme ("movie/kitsu:11614") no AnimesFHD. */
async function streams(path: string, deps: SiteDeps = siteDeps): Promise<AddonStream[]> {
  const ask = parseAsk(path)
  if (!ask) return []
  const wanted = await deps.anime(ask.kitsuId)
  // a temporada e a anterior costumam dar na mesma busca: cada uma é pedida ao site uma vez só
  const searches = new Map<string, Promise<Series[]>>()
  const search = async (name: string): Promise<Series[]> => {
    let hit = searches.get(name)
    if (!hit) {
      hit = deps.getJson(`${API}/series?pagination=1&page=1&per_page=24&q=${encodeURIComponent(name)}`).then((body) => parseSeries(body, ask.movie))
      searches.set(name, hit)
    }
    const found = await hit
    // quem tem o nome procurado como nome principal é o anime; os que só o citam nos outros nomes
    // (comercial, especial) ficam para quando nenhum o tem
    const base = titleKey(name).base
    const main = found.filter((s) => titleKey(s.title).base === base)
    return main.length ? main : found
  }
  const found = await findOnSite(wanted, ask.movie, deps, { search, names: (s) => s.names })
  if (!found) return []
  const series = found.items[0].item

  const page = await deps.getJson(`${API}/series/${series.id}?page=1&per_page=${PER_PAGE}`)
  const versions = parseVersions(page)
  // duas séries diferentes com o nome pedido (as versões de uma mesma série não contam): não dá para saber qual é
  if (found.items.some(({ item }) => item.id !== series.id && !versions.some((v) => v.seriesId === item.id))) return []

  const seo = obj(obj(page).seo)
  const own = versions.find((v) => v.seriesId === series.id) ?? {
    seriesId: series.id,
    title: series.title,
    season: 1,
    part: 0,
    label: '',
    audio: str(seo.audio) || 'legendado',
    count: typeof obj(page).episode_count === 'number' ? (obj(page).episode_count as number) : list(obj(page).episodes).length,
    episodeId: null,
  }
  // as temporadas do site no áudio da série achada, em ordem, a partir dela: a conta corrida anda por elas
  const seasons = versions.filter((v) => v.audio === own.audio).sort((a, b) => a.season - b.season || a.part - b.part)
  const at = locate(seasons.indexOf(own) >= 0 ? seasons.slice(seasons.indexOf(own)) : [own], ask.movie ? 1 : ask.number + found.before)
  if (!at) return []
  const { target, n } = at

  const listPage = Math.ceil(n / PER_PAGE)
  const episodes = target.seriesId === series.id && listPage === 1 ? page : await deps.getJson(`${API}/series/${target.seriesId}?page=${listPage}&per_page=${PER_PAGE}`)
  const id = episodeId(episodes, n)
  if (!id) return []

  const first = await deps.getJson(`${API}/episodes/${id}`)
  if (!isAsked(first, n, ask.number)) return []

  const differs = !ask.movie && (target.seriesId !== series.id || n !== ask.number)
  const where = seasons.length > 1 ? `${target.label}, ` : ''
  const note = differs ? `No site: ${target.title || series.title}, ${where}episódio ${n}` : undefined
  const name = wanted.titles[0] ?? series.title
  // o mesmo episódio nos outros áudios da mesma temporada (o dublado é outra série, com outro número)
  const same = (v: SiteVersion) => v.season === target.season && v.part === target.part
  const others = parseVersions(first).filter((v) => same(v) && v.audio !== target.audio && v.episodeId && v.episodeId !== id)
  const more = await Promise.all(
    others.slice(0, 2).map((v) =>
      quiet(deps.getJson(`${API}/episodes/${v.episodeId}`).then((body) => (isAsked(body, n, ask.number) ? parseSources(body, v.audio === 'dublado') : []))),
    ),
  )
  const seen = new Set<string>()
  return [...parseSources(first, target.audio === 'dublado'), ...more.flatMap((v) => v)]
    .filter((s) => !seen.has(s.url) && seen.add(s.url))
    .map((s) => version(NAME, ask, name, { url: s.url, dub: s.dub, note, hls: s.url.indexOf('/api/v/s6?') > 0 }))
}

export const fonte: Fonte = {
  addon: embedded('animesfhd', NAME),
  about: 'Animes dublados e legendados, até 1080p.',
  streams,
}

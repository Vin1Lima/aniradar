// Fonte embutida do site BetterAnime: o dublado é um anime à parte ("… Dublado"), as temporadas ficam juntas na
// página do anime (cada uma contando do 1) e o vídeo é do Blogger (até 720p), com o token disfarçado no player.
import { embedded } from '../addons'
import { bloggerUrl, siteDeps } from './base'
import type { Fonte, SiteDeps } from './base'
import { bloggerOf, dooEmbed, dooOptions, embedSource, gather, inSite, listEpisodes, parseResults, siteStreams } from './dooplay'
import type { Site, SiteEpisode } from './dooplay'

const SITE = 'https://betteranime.io'
const NAME = 'BetterAnime'
/** quantas opções de player de um episódio são perguntadas ao site (costuma haver uma só, "Blog") */
const MAX_OPTIONS = 3

/**
 * O vídeo do Blogger que o player do site ("/jwplayer/?source=…") esconde: o token vem de trás para a frente,
 * em base64 (é o que o JavaScript da página deles desfaz). Em algumas respostas o endereço vem em claro.
 */
export function bloggerFromEmbed(embed: string): string | null {
  const source = embedSource(embed)
  if (source === null) return /^https:\/\/www\.blogger\.com\//.test(embed) ? bloggerUrl(embed) : null
  if (source.includes('blogger.com')) return bloggerUrl(source)
  try {
    const token = atob(source).split('').reverse().join('')
    return /^[\w-]{10,}$/.test(token) ? `https://www.blogger.com/video.g?token=${token}` : null
  } catch {
    return null
  }
}

const repeats = (list: SiteEpisode[]) => {
  const count = new Map<string, number>()
  for (const e of list) count.set(`${e.season}:${e.number}`, (count.get(`${e.season}:${e.number}`) ?? 0) + 1)
  return (e: SiteEpisode) => (count.get(`${e.season}:${e.number}`) ?? 0) > 1
}

/**
 * Os episódios da página. Há anime com as temporadas misturadas numa lista só (Sousou no Frieren: duas "Temporada 1"
 * com os episódios da 1ª e da 2ª, números repetidos). Aí quem diz a temporada é o endereço: "…-episodio-3-2" é o
 * 3 da 2ª. O que continuar repetido depois disso não dá para saber de qual é: fica de fora.
 */
export function episodes(html: string): SiteEpisode[] {
  const list = listEpisodes(html)
  if (!list.some(repeats(list))) return list
  const told = list.map((e) => {
    const m = /-episodio-\d+-(\d+)\/?$/.exec(e.url)
    return m ? { ...e, season: Number(m[1]) } : e
  })
  const still = repeats(told)
  return told.filter((e) => !still(e))
}

const site = (deps: SiteDeps): Site => {
  const get = (url: string) => deps.getText(inSite(SITE, url))
  return {
    fonte: NAME,
    // a busca só olha o nome do site (em romaji)
    search: async (query) => parseResults(await get(`${SITE}/?s=${encodeURIComponent(query)}`)),
    page: get,
    episodes,
    // há temporada que também tem página própria ("Sousou no Frieren 2 Dublado"), às vezes sem episódio nenhum
    seasonsTogether: true,
    // a página do episódio só lista as opções; o player de cada uma é um pedido à parte
    videos: (html, dub) =>
      gather(
        dooOptions(html)
          .slice(0, MAX_OPTIONS)
          .map(async (option) => {
            const embed = await dooEmbed(SITE, option, get)
            const blogger = embed ? bloggerFromEmbed(embed) : null
            return blogger ? bloggerOf(blogger, dub, deps) : []
          }),
      ),
  }
}

export const fonte: Fonte = {
  addon: embedded('betteranime', NAME),
  about: 'Animes dublados e legendados, até 720p.',
  streams: (path, deps = siteDeps) => siteStreams(path, deps, site(deps)),
}

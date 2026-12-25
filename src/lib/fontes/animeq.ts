// Fonte embutida do site AnimeQ, que é o mesmo site em três endereços (animeq.cloud, animesdrive.cloud e
// animesonline.cloud): se um não responde, o pedido segue no seguinte. Cada temporada é um anime à parte
// ("Jujutsu Kaisen 2"), o dublado também ("… Dublado"), e os filmes ficam em /filme/. Os vídeos são do Blogger
// (até 720p) e arquivos mp4 em servidores do próprio site (até 1080p), alguns só com o Referer do site.
import { embedded } from '../addons'
import { bloggerUrl, siteDeps } from './base'
import type { Fonte, SiteDeps } from './base'
import { bloggerOf, dooEmbed, dooOptions, embedSource, gather, parseResults, siteStreams } from './dooplay'
import type { Site, SiteVideo } from './dooplay'

const NAME = 'AnimeQ'
/** os endereços do site, na ordem em que são tentados */
const DOMAINS = ['animeq.cloud', 'animesdrive.cloud', 'animesonline.cloud']
/** quantas opções de player de um filme são perguntadas ao site */
const MAX_OPTIONS = 4

/**
 * Os servidores de mp4 do site: o que cada um exige para entregar e a imagem que entrega, medidos em um ou dois
 * arquivos de cada um (2026-12-25). O nome que o site dá à opção não serve de qualidade: o "SD" de lá é 720p e
 * há "FullHD" que também é. Servidor fora desta lista não vira versão: os outros que aparecem nas páginas não
 * respondem, e versão que não abre é pior do que nenhuma.
 */
const SERVERS: { host: RegExp; referer: boolean; height?: number }[] = [
  { host: /(^|\.)animeflix\.blog$/i, referer: false, height: 720 },
  // sem o Referer do site, respondem 403
  { host: /(^|\.)aniplay\.online$/i, referer: true, height: 1080 },
  { host: /(^|\.)animes\.click$/i, referer: true, height: 720 },
  // entrega uns arquivos e responde 404 em outros (o player do site tem até um botão para pular para o seguinte),
  // e não dá para conferir daqui sem baixar o vídeo: vai por último, avisado, e sem prometer qualidade
  { host: /(^|\.)mangas\.cloud$/i, referer: true },
]
const SHAKY = 'Servidor instável: pode não abrir'
/** só arquivo mp4 vira versão; o resto (players "animeshd.cloud" e "strp2p.com", que saíram do ar) não dá para ler */
const MP4 = /^https:\/\/([^/:?#\s"'<>]+)\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?$/i
/** o site respondeu que a página não existe: nos outros endereços é o mesmo site, e ela também não existe */
const MISSING = /respondeu (?:com erro )?404\b/

/**
 * As páginas do site, pelo primeiro endereço que responder. O que falhou não é tentado de novo neste pedido:
 * os seguintes já vão direto ao que respondeu. Os três falharam: o erro é do último. Página que não existe
 * (episódio que o site não tem) não é falha do endereço e não troca nada.
 */
function mirror(deps: SiteDeps) {
  let at = 0
  const get = async (url: string): Promise<string> => {
    // os links das páginas vêm com o endereço de quem respondeu; aqui vale só o caminho
    const path = url.replace(/^https?:\/\/[^/]+/, '')
    for (;;) {
      const now = at
      try {
        return await deps.getText(`https://${DOMAINS[now]}${path}`)
      } catch (err) {
        if (now + 1 >= DOMAINS.length || (err instanceof Error && MISSING.test(err.message))) throw err
        if (at === now) at = now + 1
      }
    }
  }
  return { get, origin: () => `https://${DOMAINS[at]}` }
}

/**
 * Os players que já vêm na página do episódio, um por opção: o endereço do iframe (Blogger, ou um player de fora),
 * do `<video><source>` ou do "data-video-src".
 */
export function playerSources(html: string): string[] {
  return html
    .split(/<div class="animeq-player__source\b/)
    .slice(1)
    .flatMap((piece): string[] => {
      // o primeiro que aparecer no pedaço: o último pedaço leva o resto da página junto
      const m = /<iframe[^>]*\ssrc="([^"]+)"|<source[^>]*\ssrc="([^"]+)"|\sdata-video-src="([^"]+)"/.exec(piece)
      const src = m ? (m[1] ?? m[2] ?? m[3]) : null
      return src ? [src.replace(/&amp;/g, '&')] : []
    })
}

const site = (deps: SiteDeps): Site => {
  const pages = mirror(deps)

  const fromSource = async (src: string, dub: boolean): Promise<SiteVideo[]> => {
    // às vezes o iframe é uma página de fora com o vídeo do Blogger no endereço ("…/index.php?link=https://www.blogger.com/…")
    const blogger = bloggerUrl(src)
    if (blogger) return bloggerOf(blogger, dub, deps)
    // o arquivo vai para o player como está: nunca é pedido aqui (são centenas de megabytes)
    const host = MP4.exec(src)?.[1]
    const server = host && SERVERS.find((s) => s.host.test(host))
    if (!server) return []
    return [
      {
        url: src,
        dub,
        ...(server.height ? { height: server.height } : { note: SHAKY }),
        ...(server.referer ? { referer: `${pages.origin()}/` } : {}),
      },
    ]
  }

  return {
    fonte: NAME,
    // a busca olha o nome e o texto: acha também pelos nomes alternativos, que vêm no resultado
    search: async (query) => parseResults(await pages.get(`/?s=${encodeURIComponent(query)}`)),
    page: pages.get,
    videos: (html, dub) => {
      const ready = playerSources(html)
      if (ready.length) return gather(ready.map((source) => fromSource(source, dub)))
      // filme: a página só lista as opções, e o player de cada uma é um pedido à parte
      return gather(
        dooOptions(html)
          .slice(0, MAX_OPTIONS)
          .map(async (option) => {
            const embed = await dooEmbed('', option, pages.get)
            return embed ? fromSource(embedSource(embed) ?? embed, dub) : []
          }),
      )
    },
  }
}

export const fonte: Fonte = {
  addon: embedded('animeq', NAME),
  about: 'Animes e filmes dublados e legendados, até 1080p.',
  streams: (path, deps = siteDeps) => siteStreams(path, deps, site(deps)),
}

// Fonte embutida do site Meus Animes: o dublado é um anime à parte ("… Dublado"), as temporadas ficam juntas na
// página do anime (repartidas como no TMDB, cada uma contando do 1) e o player do site, que mora noutro endereço,
// diz qual é o vídeo do Blogger (até 720p). Só séries: os filmes de lá usam players de terceiros.
import { embedded } from '../addons'
import { bloggerUrl, parseAsk, siteDeps } from './base'
import type { Fonte, SiteDeps } from './base'
import { bloggerOf, inSite, parseResults, siteStreams } from './dooplay'
import type { Site } from './dooplay'

const SITE = 'https://meusanimes.blog'
const NAME = 'Meus Animes'

/** o iframe da página do episódio: o servidor do player e, no endereço, o número no TMDB, a temporada e o episódio */
const PLAYER = /<iframe[^>]*\ssrc=["']https:\/\/(serv\d+\.meusdoramas\.club)\/#\/video\/(\d+)\/(\d+)\/(\d+)\/?["']/

const site = (deps: SiteDeps): Site => ({
  fonte: NAME,
  // a busca casa palavras soltas e devolve animes parecidos: quem decide é a comparação do nome inteiro
  search: async (query) => parseResults(await deps.getText(`${SITE}/?s=${encodeURIComponent(query)}`)),
  page: (url) => deps.getText(inSite(SITE, url)),
  seasonsTogether: true,
  videos: async (html, dub) => {
    const m = PLAYER.exec(html)
    if (!m) return []
    // o mesmo pedido que o player do site faz; sem vídeo, responde {"success":false}
    const answer = (await deps.getJson(`https://${m[1]}/posts/get-video.php?tmdb=${m[2]}&season_number=${m[3]}&episode_number=${m[4]}`)) as {
      videoUrl?: unknown
    } | null
    // só o Blogger: outro endereço aqui é player de terceiros, que não dá para ler
    const blogger = typeof answer?.videoUrl === 'string' && answer.videoUrl.startsWith('https://www.blogger.com/') ? bloggerUrl(answer.videoUrl) : null
    return blogger ? bloggerOf(blogger, dub, deps) : []
  },
})

export const fonte: Fonte = {
  addon: embedded('meusanimes', NAME),
  about: 'Animes dublados e legendados, até 720p.',
  streams: async (path, deps = siteDeps) => (parseAsk(path)?.movie ? [] : siteStreams(path, deps, site(deps))),
}

// Só para os testes das fontes: um site de mentira que responde pelo endereço pedido, o Kitsu de mentira
// e a página de vídeo do Blogger (recorte de uma resposta real, com o endereço encurtado).
import type { KitsuAnime } from '../../api/kitsu'
import type { SiteDeps } from './base'

/**
 * Responde pelo endereço: vale a chave igual ao pedido e, sem ela, a mais comprida que for o começo dele.
 * Um `Error` no lugar do texto é o site fora do ar. `asked` guarda o que foi pedido, na ordem.
 */
export function fakeSite(pages: Record<string, string | Error>, animes: KitsuAnime[]) {
  const asked: string[] = []
  const getText = async (url: string) => {
    asked.push(url)
    const key =
      url in pages
        ? url
        : Object.keys(pages)
            .filter((k) => url.startsWith(k))
            .sort((a, b) => b.length - a.length)[0]
    if (key === undefined) throw new Error(`O endereço respondeu com erro 404. (${url})`)
    const page = pages[key]
    if (page instanceof Error) throw page
    return page
  }
  const deps: SiteDeps = {
    getText,
    getJson: async (url) => JSON.parse(await getText(url)) as unknown,
    anime: async (id) => {
      const found = animes.find((a) => a.id === id)
      if (!found) throw new Error(`Kitsu sem ${id}`)
      return found
    },
  }
  return { deps, asked }
}

export const FRIEREN: KitsuAnime = { id: '46474', titles: ['Sousou no Frieren', 'Frieren: Beyond Journey’s End'], episodes: 28, tv: true, prequel: null }
export const JJK2: KitsuAnime = { id: '45857', titles: ['Jujutsu Kaisen 2nd Season', 'Jujutsu Kaisen Season 2'], episodes: 23, tv: true, prequel: '42765' }
export const JJK1: KitsuAnime = { id: '42765', titles: ['Jujutsu Kaisen'], episodes: 24, tv: true, prequel: '44212' }
export const JJK0: KitsuAnime = { id: '44212', titles: ['Jujutsu Kaisen 0'], episodes: 1, tv: false, prequel: null }
export const ONE_PIECE: KitsuAnime = { id: '12', titles: ['One Piece'], episodes: null, tv: true, prequel: null }
export const UNKNOWN: KitsuAnime = { id: '1', titles: ['Um Anime Qualquer'], episodes: 12, tv: true, prequel: null }
export const KITSU = [FRIEREN, JJK2, JJK1, JJK0, ONE_PIECE, UNKNOWN]

/** o endereço direto que a página do Blogger de mentira traz para o vídeo `id` na qualidade `itag` */
export const googleVideo = (id: string, itag: number) =>
  `https://rr2---sn-oxuc5ggxuvncg-nw2el.googlevideo.com/videoplayback?expire=1798198642&ip=203.0.113.7&id=${id}&itag=${itag}&source=blogger&eaua=54KnF9cyMFk&sig=AE0s2JYw`

/** A página de um vídeo do Blogger (só a tag com os endereços): 360p (itag 18) e 720p (itag 22), como o Blogger manda. */
export const bloggerPage = (id: string, itags = [18, 22]) =>
  `<c-wiz jsrenderer="W8PsLe" class="SSPGKf" jsdata="deferred-i1" data-p="%.@.null,null,null,null,&quot;https://www.blogger.com/video.g?token\\u003dAD6v5d&quot;,[null,null,null,&quot;https://youtube.googleapis.com/iframe_api&quot;],null,[1,null,[${itags
    .map((t) => `[&quot;${googleVideo(id, t).replace(/=/g, '\\u003d').replace(/&/g, '\\u0026')}&quot;,[${t}]]`)
    .join(',')}],&quot;https://i9.ytimg.com/vi_blogger/OHE9rqJSwhk/1.jpg&quot;]]" data-node-index="0;0" jsmodel="hc6Ubd" view c-wiz data-ogpc></c-wiz>`

/** A página de um vídeo que o Blogger apagou. */
export const BLOGGER_REMOVED =
  '<c-wiz jsrenderer="W8PsLe" class="SSPGKf" jsdata="deferred-i1" data-p="%.@.null,null,null,null,&quot;https://www.blogger.com/video.g?token\\u003dAD6v5d&quot;,[null,null,null,&quot;https://youtube.googleapis.com/iframe_api&quot;],null,[2]]" data-node-index="0;0" jsmodel="hc6Ubd" view c-wiz data-ogpc></c-wiz>'

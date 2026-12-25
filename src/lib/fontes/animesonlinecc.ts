// Fonte embutida do site Animes Online CC: uma página por anime, com as temporadas juntas (cada uma contando do 1),
// e o dublado e o legendado como opções da MESMA página de episódio, em vídeos do Blogger (até 720p).
import { embedded } from '../addons'
import { siteDeps } from './base'
import type { Fonte, SiteDeps } from './base'
import { bloggerOf, framedOptions, gather, inSite, parsePosters, siteStreams } from './dooplay'
import type { Site } from './dooplay'

const SITE = 'https://animesonlinecc.to'
const NAME = 'Animes Online CC'

/** O áudio é o nome da opção; opção sem nome claro fica com o que o nome do anime diz ("Naruto Clássico Dublado"). */
function audio(option: string, dub: boolean): boolean {
  if (/dublado/i.test(option)) return true
  if (/legendado/i.test(option)) return false
  return dub
}

const site = (deps: SiteDeps): Site => ({
  fonte: NAME,
  // a busca só olha o nome do site (em romaji) e responde com um redirecionamento, que o ajudante segue
  search: async (query) => parsePosters(await deps.getText(`${SITE}/?s=${encodeURIComponent(query)}`)),
  page: (url) => deps.getText(inSite(SITE, url)),
  // os players já vêm na página, um iframe do Blogger por opção
  videos: (html, dub) => gather(framedOptions(html).map((o) => bloggerOf(o.src, audio(o.name, dub), deps))),
  seasonsTogether: true,
})

export const fonte: Fonte = {
  addon: embedded('animesonlinecc', NAME),
  about: 'Animes dublados e legendados, até 720p.',
  streams: (path, deps = siteDeps) => siteStreams(path, deps, site(deps)),
}

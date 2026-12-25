import { expect, it } from 'vitest'
import { fonte } from './animesonlinecc'
import { BLOGGER_REMOVED, bloggerPage, fakeSite, googleVideo, KITSU } from './fake-site'

const SITE = 'https://animesonlinecc.to'

// Recortes de respostas reais do site (2026-12-25); os tokens do Blogger foram encurtados.

const SEARCH_JJK =
  '<header><h1>Você pesquisou por: Jujutsu Kaisen</h1></header><div id="archive-content" class="animation-2 items2"><article class="item se tvshows" id="post-66748"><div class="poster"> <a href="https://animesonlinecc.to/anime/jujutsu-kaisen-hd/"><img src="https://animesonlinecc.to/wp-content/uploads/2020/09/voajKwMZyb8Zj8Ahc2PhPQ67EAe-185x278.jpg" alt="Jujutsu Kaisen"></a><div class="rating"><span class="icon-star2"></span> 7.7</div></div><div class="data"><h3> <a href="https://animesonlinecc.to/anime/jujutsu-kaisen-hd/">Jujutsu Kaisen</a></h3></div></article></div>'

const SEARCH_ONE_PIECE = SEARCH_JJK.replace(/Jujutsu Kaisen/g, 'One Piece').replace(/jujutsu-kaisen-hd/g, 'one-piece')

const SEARCH_EMPTY =
  '<header><h1>Você pesquisou por: Your Name</h1></header><div class="no-result animation-2"><h2>Nenhum resultado encontrado.</h2> <strong>Sugestões:</strong><ul><li>Certifique-se de que a pesquisa esta correta.</li></ul></div>'

/** um episódio da lista, do jeito que o site escreve */
const li = (slug: string, n: number) =>
  `<li><div class="imagen"><a href="${SITE}/episodio/${slug}-episodio-${n}/"><img src="${SITE}/wp-content/uploads/2020/09/sVBI6TaP2ueqouYQRvlZu3z85QX-300x170.jpg"></a></div><div class="numerando">Ep - ${n}</div><div class="episodiotitle"> <a href="${SITE}/episodio/${slug}-episodio-${n}/">Episodio ${n}</a> <span class="date">Sep. 20, 2020</span></div></li>`

const season = (number: number, first: boolean, items: string[]) =>
  `<div class="se-c"><div class="se-q"> <span class="se-t ${first ? 'se-o' : ''}">${number}</span> <span class="title">Temporada  ${number} </span></div><div class="se-a" style='display:block'><ul class="episodios">\n${items.join('\n')}\n</ul></div></div>`

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** a página de Jujutsu Kaisen: as temporadas juntas, cada uma contando do 1 */
const ANIME_JJK = `<div class="sheader"><div class="poster"> <img src="${SITE}/wp-content/uploads/2020/09/voajKwMZyb8Zj8Ahc2PhPQ67EAe-185x278.jpg" alt="Jujutsu Kaisen"></div><div class="data"><h1>Jujutsu Kaisen Todos os Episodios Online</h1></div></div>
<div id="seasons">
${season(1, true, range(1, 24).map((n) => li('jujutsu-kaisen', n)))}
${season(2, false, range(1, 23).map((n) => li('jujutsu-kaisen-2', n)))}
</div>`

/** One Piece no site: "temporadas" 19 a 21 com a contagem corrida, sem os episódios de antes do 835 */
const ANIME_ONE_PIECE = `<h1>One Piece Todos os Episodios Online</h1>
<div id="seasons">
${season(19, true, [li('one-piece', 835), li('one-piece', 878)])}
${season(20, false, [li('one-piece', 879), li('one-piece', 1000)])}
${season(21, false, [li('one-piece', 1180)])}
</div>`

const EPISODE_BOTH =
  '<div id="playex" class="player_sist"><div class="playex"><div id="option-1" class="play-box-iframe fixidtab"> <iframe class="metaframe rptss" allow="autoplay" sandbox="allow-scripts allow-same-origin" src="https://www.blogger.com/video.g?token=AD6v5dwMQ44cxOTS" frameborder="0" allowfullscreen></iframe></div><div id="option-2" class="play-box-iframe fixidtab"> <iframe class="metaframe rptss" allow="autoplay" sandbox="allow-scripts allow-same-origin" src="https://www.blogger.com/video.g?token=AD6v5dwxLPysZVT8" frameborder="0" allowfullscreen></iframe></div></div><div class="control"><nav class="controles"><ul class="list"></ul></nav></div></div><nav class="player"><ul class="options"><li><ul class="idTabs sourceslist scrolling"><li><a class="options" href="#option-1"> <b class="icon-play_arrow"></b> Dublado </a></li><li><a class="options" href="#option-2"> <b class="icon-play_arrow"></b> Legendado </a></li></ul></li></ul></nav><div class="pag_episodes"><div class="item"> <a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-episodio-2/" title="Jujutsu Kaisen Episodio 2"> <span>Proximo episodio</span> <i class="icon-chevron-right"></i> </a></div></div>'

const EPISODE_SUB_ONLY =
  '<div id="playex" class="player_sist"><div class="playex"><div id="option-1" class="play-box-iframe fixidtab"> <iframe class="metaframe rptss" allow="autoplay" sandbox="allow-scripts allow-same-origin" src="https://www.blogger.com/video.g?token=AD6v5dzf3NbL8imt" frameborder="0" allowfullscreen></iframe></div></div><div class="control"><nav class="controles"><ul class="list"></ul></nav></div></div><nav class="player"><ul class="options"><li><ul class="idTabs sourceslist scrolling"><li><a class="options" href="#option-1"> <b class="icon-play_arrow"></b> Legendado </a></li></ul></li></ul></nav>'

const DUB = 'https://www.blogger.com/video.g?token=AD6v5dwMQ44cxOTS'
const SUB = 'https://www.blogger.com/video.g?token=AD6v5dwxLPysZVT8'
const SUB_S2 = 'https://www.blogger.com/video.g?token=AD6v5dzf3NbL8imt'

const pages = (more: Record<string, string | Error> = {}) => ({
  [`${SITE}/?s=`]: SEARCH_EMPTY,
  [`${SITE}/?s=Jujutsu%20Kaisen`]: SEARCH_JJK,
  [`${SITE}/?s=One%20Piece`]: SEARCH_ONE_PIECE,
  [`${SITE}/anime/jujutsu-kaisen-hd/`]: ANIME_JJK,
  [`${SITE}/anime/one-piece/`]: ANIME_ONE_PIECE,
  [`${SITE}/episodio/jujutsu-kaisen-episodio-1/`]: EPISODE_BOTH,
  [`${SITE}/episodio/jujutsu-kaisen-2-episodio-1/`]: EPISODE_SUB_ONLY,
  [`${SITE}/episodio/one-piece-episodio-1000/`]: EPISODE_SUB_ONLY,
  [DUB]: bloggerPage('dub'),
  [SUB]: bloggerPage('sub'),
  [SUB_S2]: bloggerPage('s2', [18]),
  ...more,
})

it('é a fonte "Animes Online CC" da lista de add-ons', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.animesonlinecc', name: 'Animes Online CC', base: 'vistream://animesonlinecc' })
  expect(fonte.about).toMatch(/dublados e legendados/)
})

it('episódio com dublado e legendado: as duas opções da mesma página, cada qualidade uma versão, a melhor primeiro', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:42765:1', deps)).toEqual([
    { addon: 'Animes Online CC', title: 'Jujutsu Kaisen - Episódio 1', details: ['Dublado · 720p'], url: googleVideo('dub', 22), resolution: 720, ua: 'ViStream' },
    { addon: 'Animes Online CC', title: 'Jujutsu Kaisen - Episódio 1', details: ['Legendado · 720p'], url: googleVideo('sub', 22), resolution: 720, ua: 'ViStream' },
    { addon: 'Animes Online CC', title: 'Jujutsu Kaisen - Episódio 1', details: ['Dublado · 360p'], url: googleVideo('dub', 18), resolution: 360, ua: 'ViStream' },
    { addon: 'Animes Online CC', title: 'Jujutsu Kaisen - Episódio 1', details: ['Legendado · 360p'], url: googleVideo('sub', 18), resolution: 360, ua: 'ViStream' },
  ])
  expect(asked).toEqual([`${SITE}/?s=Jujutsu%20Kaisen`, `${SITE}/anime/jujutsu-kaisen-hd/`, `${SITE}/episodio/jujutsu-kaisen-episodio-1/`, DUB, SUB])
})

it('vídeo que o Blogger apagou não vira versão: fica o que sobrou', async () => {
  const { deps } = fakeSite(pages({ [DUB]: BLOGGER_REMOVED }), KITSU)
  const streams = await fonte.streams('series/kitsu:42765:1', deps)
  expect(streams.map((s) => s.details)).toEqual([['Legendado · 720p'], ['Legendado · 360p']])
  const { deps: none } = fakeSite(pages({ [DUB]: BLOGGER_REMOVED, [SUB]: new Error('O endereço respondeu com erro 500.') }), KITSU)
  expect(await fonte.streams('series/kitsu:42765:1', none)).toEqual([])
})

it('temporada seguinte: está na página da primeira, com a conta recomeçando', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:45857:1', deps)).toEqual([
    {
      addon: 'Animes Online CC',
      title: 'Jujutsu Kaisen 2nd Season - Episódio 1',
      details: ['Legendado · 360p', 'No site: Jujutsu Kaisen, temporada 2, episódio 1'],
      url: googleVideo('s2', 18),
      resolution: 360,
      ua: 'ViStream',
    },
  ])
  expect(asked).toContain(`${SITE}/episodio/jujutsu-kaisen-2-episodio-1/`)
  // o filme que vem antes na história não entra na busca
  expect(asked.some((u) => u.includes('Kaisen%200'))).toBe(false)
})

it('contagem corrida (One Piece): vale o número; episódio que o site não tem, nada', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  const streams = await fonte.streams('series/kitsu:12:1000', deps)
  expect(streams.map((s) => [s.title, s.details])).toEqual([['One Piece - Episódio 1000', ['Legendado · 360p']]])
  expect(asked).toContain(`${SITE}/episodio/one-piece-episodio-1000/`)
  expect(await fonte.streams('series/kitsu:12:1', deps)).toEqual([])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const { deps, asked } = fakeSite(pages({ [`${SITE}/?s=Um%20Anime%20Qualquer`]: SEARCH_JJK }), KITSU)
  expect(await fonte.streams('series/kitsu:1:3', deps)).toEqual([])
  expect(asked.every((u) => u.startsWith(`${SITE}/?s=`))).toBe(true)
  // o site não tem filmes: o de nome parecido com a série não é a série
  expect(await fonte.streams('movie/kitsu:44212', deps)).toEqual([])
})

it('pedido que não é de anime do Kitsu não vai ao site', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/tt0903747:1:1', deps)).toEqual([])
  expect(asked).toEqual([])
})

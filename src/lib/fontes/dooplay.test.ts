import { expect, it } from 'vitest'
import {
  bloggerOf,
  dooEmbed,
  dooOptions,
  embedSource,
  firstOfEach,
  framedOptions,
  listEpisodes,
  parsePosters,
  parseResults,
  pickEpisode,
  siteStreams,
} from './dooplay'
import type { Site, SiteEpisode } from './dooplay'
import { BLOGGER_REMOVED, bloggerPage, fakeSite, googleVideo, KITSU } from './fake-site'

// Recortes de respostas reais (2026-12-25), só com o que as leituras usam.

const RESULTS = `<div class="search-page">
<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"><a href="https://animeq.cloud/filme/jujutsu-kaisen-0-o-filme-dublado"><img data-perfmatters-preload src="https://animeq.cloud/wp-content/uploads/2026/01/yzkgx79vj1KsZBzxFBIsQBwBkPE-150x150.jpg" alt="Jujutsu Kaisen 0: O Filme Dublado" fetchpriority="high"><span class="movies">Movie</span></a></div></div><div class="details"><div class="title"><a href="https://animeq.cloud/filme/jujutsu-kaisen-0-o-filme-dublado">Jujutsu Kaisen 0: O Filme Dublado</a></div><div class="meta"><span class="year">2021</span></div><div class="contenido"><p>Título Alternativo: Jujutsu Kaisen 0: O Filme Dublado, 劇場版 呪術廻戦 0 Sinopse: Quando Yuta Okkotsu era pequeno, sua amiga Rika Orimoto morreu num acidente de trânsito, bem na sua frente. Ela se ...</p></div></div></article></div>
<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"><a href="https://animeq.cloud/anime/jujutsu-kaisen-shimetsu-kaiyuu-zenpen"><img data-perfmatters-preload src="https://animeq.cloud/wp-content/uploads/2026/01/zKFkzRn1UyE11Jv9CJjVmvmQFvR-150x150.jpg" alt="Jujutsu Kaisen: Shimetsu Kaiyuu &#8211; Zenpen" fetchpriority="high"><span class="tvshows">TV</span></a></div></div><div class="details"><div class="title"><a href="https://animeq.cloud/anime/jujutsu-kaisen-shimetsu-kaiyuu-zenpen">Jujutsu Kaisen: Shimetsu Kaiyuu &#8211; Zenpen</a></div><div class="meta"><span class="rating">IMDb 8.6</span><span class="year">2023</span></div><div class="contenido"><p>Título Alternativo: Jujutsu Kaisen 3rd Season, 呪術廻戦 「死滅回游 前編」, Jujutsu Kaisen: The Culling Game Part 1 Sinopse: Jujutsu Kaisen: Shimetsu Kaiyuu – Zenpen acompanha o início de um novo e perigoso ...</p></div></div></article></div>
<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"><a href="https://animeq.cloud/anime/sousou-no-friere-dublado"><img data-perfmatters-preload src="https://animeq.cloud/wp-content/uploads/2025/12/tjdfiiZVgmX05DEjGO97PUVSmHx-150x150.jpg" alt="Sousou no Friere Dublado" fetchpriority="high"><span class="tvshows">TV</span></a></div></div><div class="details"><div class="title"><a href="https://animeq.cloud/anime/sousou-no-friere-dublado">Sousou no Friere Dublado</a></div><div class="meta"><span class="rating">IMDb 8.921</span><span class="year">2023</span></div><div class="contenido"><p>Título Alternativo: Frieren at the Funeral, Frieren The Slayer, 葬送のフリーレン, Frieren: Beyond Journey&#8217;s End Sinopse: Durante a jornada de uma década para derrotar o Rei Demônio, os membros do ...</p></div></div></article></div>
<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"> <a href="https://meusanimes.blog/a/jujutsu-kaisen/"> <img src="https://meusanimes.blog/wp-content/uploads/2025/04/coMNNwjHY4BZTqMIsklanMf2Wp7-150x150.jpg" alt="Jujutsu Kaisen" /> <span class="tvshows"> TV </span> </a></div></div><div class="details"><div class="title"> <a href="https://meusanimes.blog/a/jujutsu-kaisen/">Jujutsu Kaisen</a></div><div class="meta"> <span class="rating">IMDb 8.585</span> <span class="year">2020</span></div><div class="contenido"><p>Jujutsu Kaisen – Legendado: Sofrimento, arrependimento, vergonha: os sentimentos negativos dos humanos tornam-se Maldições, causando terríveis acidentes que podem levar até mesmo à morte. E pra ...</p></div></div></article></div>
<div class="result-item"><article><div class="details"><div class="title"><a href="https://animeq.cloud/anime/x">Nome Cortado</a></div><div class="contenido"><p>Título Alternativo: Um Nome Inteiro, Outro Nome Que Foi Cort ...</p></div></div></article></div>
</div>`

it('lê os resultados da busca: endereço, nome sem entidades, filme ou série e os nomes alternativos', () => {
  expect(parseResults(RESULTS)).toEqual([
    {
      url: 'https://animeq.cloud/filme/jujutsu-kaisen-0-o-filme-dublado',
      title: 'Jujutsu Kaisen 0: O Filme Dublado',
      // o alternativo igual ao nome não se repete, e o que não tem letras nossas não serve para comparar
      names: ['Jujutsu Kaisen 0: O Filme Dublado'],
      movie: true,
    },
    {
      url: 'https://animeq.cloud/anime/jujutsu-kaisen-shimetsu-kaiyuu-zenpen',
      title: 'Jujutsu Kaisen: Shimetsu Kaiyuu – Zenpen',
      names: ['Jujutsu Kaisen: Shimetsu Kaiyuu – Zenpen', 'Jujutsu Kaisen 3rd Season', 'Jujutsu Kaisen: The Culling Game Part 1'],
      movie: false,
    },
    {
      url: 'https://animeq.cloud/anime/sousou-no-friere-dublado',
      title: 'Sousou no Friere Dublado',
      names: ['Sousou no Friere Dublado', 'Frieren at the Funeral', 'Frieren The Slayer', 'Frieren: Beyond Journey’s End'],
      movie: false,
    },
    { url: 'https://meusanimes.blog/a/jujutsu-kaisen/', title: 'Jujutsu Kaisen', names: ['Jujutsu Kaisen'], movie: false },
    // a lista de nomes cortada pelo site ("…"): o último, pela metade, não entra
    { url: 'https://animeq.cloud/anime/x', title: 'Nome Cortado', names: ['Nome Cortado', 'Um Nome Inteiro'], movie: false },
  ])
  expect(parseResults('<header><h1>Você pesquisou por: Your Name</h1></header><div class="no-result animation-2"></div>')).toEqual([])
})

it('lê a busca em cartazes do Animes Online CC', () => {
  const html =
    '<header><h1>Você pesquisou por: Naruto</h1></header><div id="archive-content" class="animation-2 items2"><article class="item se tvshows" id="post-38741"><div class="poster"> <a href="https://animesonlinecc.to/anime/boruto-naruto-next-generations/"><img src="https://animesonlinecc.to/wp-content/uploads/2020/09/7dde-185x278.jpg" alt="Boruto: Naruto Next Generations"></a><div class="rating"><span class="icon-star2"></span> 7.2</div></div><div class="data"><h3> <a href="https://animesonlinecc.to/anime/boruto-naruto-next-generations/">Boruto: Naruto Next Generations</a></h3></div></article></div><div id="archive-content" class="animation-2 items2"><article class="item se tvshows" id="post-14317"><div class="poster"> <a href="https://animesonlinecc.to/anime/naruto/"><img src="https://animesonlinecc.to/wp-content/uploads/2019/06/lTVh-185x278.jpg" alt="Naruto Clássico Dublado"></a><div class="rating"><span class="icon-star2"></span> 7.7</div></div><div class="data"><h3> <a href="https://animesonlinecc.to/anime/naruto/">Naruto Clássico Dublado</a></h3></div></article></div>'
  expect(parsePosters(html)).toEqual([
    { url: 'https://animesonlinecc.to/anime/boruto-naruto-next-generations/', title: 'Boruto: Naruto Next Generations', names: ['Boruto: Naruto Next Generations'], movie: false },
    { url: 'https://animesonlinecc.to/anime/naruto/', title: 'Naruto Clássico Dublado', names: ['Naruto Clássico Dublado'], movie: false },
  ])
})

const brief = (list: SiteEpisode[]) => list.map((e) => `${e.season}x${e.number} ${e.url.replace(/^https:\/\/[^/]+\/[^/]+\//, '')}`)

it('lista os episódios do tema padrão: "Ep - N" com a temporada no cabeçalho', () => {
  const html = `<div id="seasons">
<div class="se-c"><div class="se-q"> <span class="se-t se-o">1</span> <span class="title">Temporada  1 </span></div><div class="se-a" style='display:block'><ul class="episodios">
<li><div class="imagen"><a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-episodio-1/"><img src="https://animesonlinecc.to/wp-content/uploads/2020/09/sVBI-300x170.jpg"></a></div><div class="numerando">Ep - 1</div><div class="episodiotitle"> <a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-episodio-1/">Episodio 1</a> <span class="date">Sep. 20, 2020</span></div></li>
<li><div class="imagen"><a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-episodio-24/"><img src="https://animesonlinecc.to/wp-content/uploads/2021/03/zIG6-300x170.jpg"></a></div><div class="numerando">Ep - 24</div><div class="episodiotitle"> <a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-episodio-24/">Episodio 24</a> <span class="date">Mar. 26, 2021</span></div></li>
</ul></div></div>
<div class="se-c"><div class="se-q"> <span class="se-t ">2</span> <span class="title">Temporada  2 </span></div><div class="se-a" style='display:block'><ul class="episodios">
<li><div class="imagen"><a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-2-episodio-1/"><img src="https://animesonlinecc.to/wp-content/uploads/2023/07/vkyk-300x170.jpg"></a></div><div class="numerando">Ep - 1</div><div class="episodiotitle"> <a href="https://animesonlinecc.to/episodio/jujutsu-kaisen-2-episodio-1/">Episodio 1</a> <span class="date">Jul. 06, 2023</span></div></li>
</ul></div></div>`
  expect(brief(listEpisodes(html))).toEqual(['1x1 jujutsu-kaisen-episodio-1/', '1x24 jujutsu-kaisen-episodio-24/', '2x1 jujutsu-kaisen-2-episodio-1/'])
})

it('lista os episódios escritos como "temporada - episódio" (aspas simples)', () => {
  const html = `<div id='seasons'><div class='se-c'><div class='se-q'><span class='se-t se-o'>1</span><span class='title'>Temporada 1 <i></i></span></div><div class='se-a' style="display:block"><ul class='episodios'><li class='mark-1'><div class='imagen'></div><div class='numerando'>1 - 1</div><div class='episodiotitle'><a href='https://meusanimes.blog/e/jujutsu-kaisen-1-episodio-1/'>Episódio 1</a> <span class='date'>Oct. 03, 2020</span></div></li><li class='mark-24'><div class='imagen'></div><div class='numerando'>1 - 24</div><div class='episodiotitle'><a href='https://meusanimes.blog/e/jujutsu-kaisen-1-episodio-24/'>Episódio 24</a> <span class='date'>Mar. 27, 2021</span></div></li></ul></div></div><div class='se-c'><div class='se-q'><span class='se-t'>2</span><span class='title'>Temporada 2 <i></i></span></div><div class='se-a'><ul class='episodios'><li class='mark-1'><div class='imagen'></div><div class='numerando'>2 - 1</div><div class='episodiotitle'><a href='https://meusanimes.blog/e/jujutsu-kaisen-2-episodio-1/'>Episódio 1</a> <span class='date'>Jul. 06, 2023</span></div></li></ul></div></div></div>`
  expect(brief(listEpisodes(html))).toEqual(['1x1 jujutsu-kaisen-1-episodio-1/', '1x24 jujutsu-kaisen-1-episodio-24/', '2x1 jujutsu-kaisen-2-episodio-1/'])
})

it('lista os episódios com o número só no texto do link ("2 - Episódio")', () => {
  const html = `<div id='seasons'>
<div class='se-c'><div class='se-q'><span class='se-t se-o'>1</span><span class='title'>Temporada 1 <i>Jan. 01, 2020</i></span></div><div class='se-a' style="display:block"><ul class='episodios'>
<li class='mark-1'><div class='imagen'><div class='contentImg' data-thumb='https://betteranime.io/wp-content/uploads/2026/01/6889.webp'><div class='coverImg'></div></div></div><div class='episodiotitle' style='padding-left: 110px'><a href='https://betteranime.io/episodios/jujutsu-kaisen-episodio-1/'>1 - Episódio</a> <span class='timeAgo' data-time='2026-01-08T19:23:25+00:00'></span></div></li>
<li class='mark-50'><div class='imagen'></div><div class='episodiotitle' style='padding-left: 110px'><a href='https://betteranime.io/episodios/one-piece-filler-50/'>50 - Filler - Usopp vs Daddy carregador de crianças.</a> <span class='timeAgo'></span></div></li>
</ul></div></div>
<div class='se-c'><div class='se-q'><span class='se-t'>2</span><span class='title'>Temporada 2 <i>Jan. 01, 2023</i></span></div><div class='se-a'><ul class='episodios'>
<li class='mark-1'><div class='imagen'></div><div class='episodiotitle' style='padding-left: 110px'><a href='https://betteranime.io/episodios/jujutsu-kaisen-2-episodio-1/'>1 - Episódio - Inventario Oculto</a> <span class='timeAgo'></span></div></li>
</ul></div></div>`
  expect(brief(listEpisodes(html))).toEqual(['1x1 jujutsu-kaisen-episodio-1/', '1x50 one-piece-filler-50/', '2x1 jujutsu-kaisen-2-episodio-1/'])
})

const CARDS = `<div id='seasons'>
<div class='se-c'><div class='se-q'><span class='se-t se-o'>ep</span><span class='title'>Temporada ep <i>Dec. 22, 1999</i></span></div><div class='se-a' style="display:block"><div class='episodios-grid'>
<div class='episode-card' data-episode-number='1022.5' data-episode-title='Episódio Especial 1022.5'><a href='https://animeq.cloud/episodio/one-piece-episodio-1022-5'><img src="https://animeq.cloud/wp-content/uploads/1999/01/One-Piece-300x170.jpg" class="episode-thumbnail"></a></div>
</div></div></div>
<div class='se-c'><div class='se-q'><span class='se-t'>1</span><span class='title'>Temporada 1 <i>Oct. 20, 1999</i></span></div><div class='se-a'><div class='episodios-grid'>
<div class='episode-card' data-episode-number='01' data-episode-title='Episódio 01'><a href='https://animeq.cloud/episodio/one-piece-episodio-01'><img src='https://animeq.cloud/wp-content/uploads/a-300x170.jpg' class='episode-thumbnail'></a></div>
<div class='episode-card' data-episode-number='16' data-episode-title='Episódio 16 - Batalha de Grupos 2 -'><a href='https://animeq.cloud/episodio/jujutsu-kaisen-episodio-16'><img src='https://animeq.cloud/wp-content/uploads/2025/12/bDM0-300x170.jpg' class='episode-thumbnail'></a><div class='episode-info'><span class='episode-label'>Jujutsu Kaisen</span><h3 class='episode-title'><a href='https://animeq.cloud/episodio/jujutsu-kaisen-episodio-16'>Episódio 16</a></h3></div><a href='https://animeq.cloud/episodio/jujutsu-kaisen-episodio-16' class='episode-mini-number' hidden aria-label='Assistir episódio 16'>16</a></div>
<div class='episode-card' data-episode-number='16' data-episode-title='Episódio 16 - Batalha de Grupos 2 -'><a href='https://animeq.cloud/episodio/jujutsu-kaisen-dublado-episodio-16'><img src='https://animeq.cloud/wp-content/uploads/2025/12/bDM0-300x170.jpg' class='episode-thumbnail'></a></div>
</div></div></div>
<div class='se-c'><div class='se-q'><span class='se-t'>22</span><span class='title'>Temporada 22 <i>Jun. 01, 2024</i></span></div><div class='se-a'><div class='episodios-grid'>
<div class='episode-card' data-episode-number='1108' data-episode-title='Episódio 1108'><a href='https://animeq.cloud/episodio/one-piece-episodio-1108'><img src='x.jpg'></a></div>
<div class='episode-card' data-episode-number='1108-5' data-episode-title='Episódio Especial 1108.5'><a href='https://animeq.cloud/episodio/one-piece-episodio-1108-5'><img src='x.jpg'></a></div>
</div></div></div>
</div>`

it('lista os episódios em cartões: sem os especiais (temporada "ep", "1108-5") e com o primeiro de cada número', () => {
  expect(brief(listEpisodes(CARDS))).toEqual([
    '1x1 one-piece-episodio-01',
    '1x16 jujutsu-kaisen-episodio-16',
    '1x16 jujutsu-kaisen-dublado-episodio-16',
    '22x1108 one-piece-episodio-1108',
  ])
  expect(brief(firstOfEach(listEpisodes(CARDS)))).toEqual(['1x1 one-piece-episodio-01', '1x16 jujutsu-kaisen-episodio-16', '22x1108 one-piece-episodio-1108'])
  expect(listEpisodes("<div id='seasons'><div class='none'>Ainda não há episódios nesta temporada.</div></div>")).toEqual([])
})

const eps = (...list: [number, number][]): SiteEpisode[] => list.map(([season, number]) => ({ season, number, url: `https://s.test/${season}/${number}` }))
const ask = (number: number, movie = false) => ({ movie, number, kitsuId: '1' })

it('escolhe o episódio; na dúvida entre temporadas que recomeçam a conta, nenhum', () => {
  const restarting = eps([1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3], [2, 4])
  expect(pickEpisode(restarting, ask(2), 0)).toMatchObject({ season: 1, number: 2 })
  // a 1ª temporada da página não tem o 4: o 4 da 2ª é outro episódio, não o pedido
  expect(pickEpisode(restarting, ask(4), 0)).toBeNull()
  // pedido de temporada seguinte (3 episódios antes): a posição na lista inteira
  expect(pickEpisode(restarting, ask(1), 3)).toMatchObject({ season: 2, number: 1 })
  // contagem corrida repartida em temporadas (One Piece): o número vale em qualquer uma
  const running = eps([19, 835], [19, 836], [20, 900], [21, 1180])
  expect(pickEpisode(running, ask(900), 0)).toMatchObject({ season: 20, number: 900 })
  expect(pickEpisode(running, ask(5), 0)).toBeNull()
})

it('lê os players que já vêm na página, com o nome de cada opção', () => {
  const html =
    '<div id="playex" class="player_sist"><div class="playex"><div id="option-1" class="play-box-iframe fixidtab"> <iframe class="metaframe rptss" allow="autoplay" sandbox="allow-scripts allow-same-origin" src="https://www.blogger.com/video.g?token=AD6v5dwMQ44c" frameborder="0" allowfullscreen></iframe></div><div id="option-2" class="play-box-iframe fixidtab"> <iframe class="metaframe rptss" allow="autoplay" sandbox="allow-scripts allow-same-origin" src="https://www.blogger.com/video.g?token=AD6v5dwxLPys" frameborder="0" allowfullscreen></iframe></div></div></div><nav class="player"><ul class="options"><li><ul class="idTabs sourceslist scrolling"><li><a class="options" href="#option-1"> <b class="icon-play_arrow"></b> Dublado </a></li><li><a class="options" href="#option-2"> <b class="icon-play_arrow"></b> Legendado </a></li></ul></li></ul></nav>'
  expect(framedOptions(html)).toEqual([
    { name: 'Dublado', src: 'https://www.blogger.com/video.g?token=AD6v5dwMQ44c' },
    { name: 'Legendado', src: 'https://www.blogger.com/video.g?token=AD6v5dwxLPys' },
  ])
})

it('lê as opções de player que o tema busca depois (sem o trailer), em qualquer ordem dos atributos', () => {
  const html =
    "<ul id='playeroptionsul' class='ajax_mode'><li id='player-option-trailer' class='dooplay_player_option' data-post='60479' data-type='movie' data-nume='trailer'><i class='fas fa-play-circle'></i><span class='title'>Watch trailer</span><span class='flag'><i class='yt fab fa-youtube'></i></span><span class='loader'></span></li><li id='player-option-1' class='dooplay_player_option' data-type='movie' data-post='60479' data-nume='1'><i class='fas fa-play-circle'></i><span class='title'>FullHD / HLS</span><span class='flag'><img src=\"https://animeq.cloud/wp-content/themes/dooplay/assets/img/flags/jp.png\"></span><span class='loader'></span></li><li id='player-option-2' class='dooplay_player_option' data-type='movie' data-post='60479' data-nume='2'><i class='fas fa-play-circle'></i><span class='title'>FHD</span><span class='loader'></span></li></ul>"
  expect(dooOptions(html)).toEqual([
    { post: '60479', type: 'movie', nume: '1', title: 'FullHD / HLS' },
    { post: '60479', type: 'movie', nume: '2', title: 'FHD' },
  ])
})

it('pergunta ao site o player de uma opção e lê o endereço que vem dentro', async () => {
  const { deps, asked } = fakeSite(
    {
      'https://animeq.cloud/wp-json/dooplayer/v2/60479/movie/1':
        '{"embed_url":"https:\\/\\/animeq.cloud\\/jwplayer?source=https%3A%2F%2Faniplay.online%2FMidias%2FAnimes%2FLetra-J%2FJujutsu-Kaisen-0-O-Filme%2F01.mp4&id=60479&type=mp4","type":"mp4"}',
      'https://animeq.cloud/wp-json/dooplayer/v2/60479/movie/2': '{"embed_url":"https:\\/\\/animeshd.cloud\\/#kjovtj","type":"iframe"}',
      'https://animeq.cloud/wp-json/dooplayer/v2/60479/movie/3': '<html>erro</html>',
    },
    [],
  )
  const option = (nume: string) => ({ post: '60479', type: 'movie', nume, title: 'FHD' })
  const embed = await dooEmbed('https://animeq.cloud', option('1'), deps.getText)
  expect(embed).toBe('https://animeq.cloud/jwplayer?source=https%3A%2F%2Faniplay.online%2FMidias%2FAnimes%2FLetra-J%2FJujutsu-Kaisen-0-O-Filme%2F01.mp4&id=60479&type=mp4')
  expect(embedSource(embed!)).toBe('https://aniplay.online/Midias/Animes/Letra-J/Jujutsu-Kaisen-0-O-Filme/01.mp4')
  expect(await dooEmbed('https://animeq.cloud', option('2'), deps.getText)).toBe('https://animeshd.cloud/#kjovtj')
  expect(embedSource('https://animeshd.cloud/#kjovtj')).toBeNull()
  expect(await dooEmbed('https://animeq.cloud', option('3'), deps.getText)).toBeNull()
  expect(asked).toHaveLength(3)
})

it('vídeo do Blogger: uma versão por qualidade, com a identificação do player; apagado ou de outro lugar, nada', async () => {
  const { deps } = fakeSite({ 'https://www.blogger.com/video.g?token=AAA': bloggerPage('aaa'), 'https://www.blogger.com/video.g?token=GONE': BLOGGER_REMOVED }, [])
  expect(await bloggerOf('https://www.blogger.com/video.g?token=AAA', true, deps)).toEqual([
    { url: googleVideo('aaa', 22), height: 720, dub: true, ua: 'ViStream' },
    { url: googleVideo('aaa', 18), height: 360, dub: true, ua: 'ViStream' },
  ])
  expect(await bloggerOf('https://www.blogger.com/video.g?token=GONE', false, deps)).toEqual([])
  expect(await bloggerOf('https://animeshd.cloud/#powtby', false, deps)).toEqual([])
})

/** Um site mínimo: a busca devolve o que está em `entries`, e cada página é o próprio endereço. */
function tiny(entries: { url: string; title: string; movie?: boolean }[], episodes: SiteEpisode[]): Site & { opened: string[] } {
  const opened: string[] = []
  return {
    opened,
    fonte: 'Site X',
    search: async () => entries.map((e) => ({ url: e.url, title: e.title, names: [e.title], movie: !!e.movie })),
    page: async (url) => {
      opened.push(url)
      if (url.includes('quebrada')) throw new Error('fora do ar')
      return url
    },
    episodes: () => episodes,
    videos: async (html, dub) => [
      { url: `${html}#360`, dub, height: 360 },
      { url: `${html}#1080`, dub, height: 1080, referer: 'https://s.test/' },
    ],
  }
}

it('monta as versões: a melhor primeiro, e uma página que falha não derruba a outra', async () => {
  const { deps } = fakeSite({}, KITSU)
  const site = tiny(
    [
      { url: 'https://s.test/quebrada', title: 'Jujutsu Kaisen Dublado' },
      { url: 'https://s.test/jjk', title: 'Jujutsu Kaisen' },
      { url: 'https://s.test/outro', title: 'Jujutsu Kaisen 0: O Filme', movie: true },
    ],
    eps([1, 1], [1, 2]),
  )
  expect(await siteStreams('series/kitsu:42765:2', deps, site)).toEqual([
    { addon: 'Site X', title: 'Jujutsu Kaisen - Episódio 2', details: ['Legendado · 1080p'], url: 'https://s.test/1/2#1080', resolution: 1080, referer: 'https://s.test/' },
    { addon: 'Site X', title: 'Jujutsu Kaisen - Episódio 2', details: ['Legendado · 360p'], url: 'https://s.test/1/2#360', resolution: 360 },
  ])
  // o filme de nome parecido não é aberto num pedido de episódio
  expect(site.opened).not.toContain('https://s.test/outro')
})

it('temporada seguinte na página da primeira: conta os episódios de antes e diz onde caiu', async () => {
  const { deps } = fakeSite({}, KITSU)
  const s1 = Array.from({ length: 24 }, (_, i): [number, number] => [1, i + 1])
  const site = tiny([{ url: 'https://s.test/jjk', title: 'Jujutsu Kaisen' }], eps(...s1, [2, 1], [2, 2]))
  const streams = await siteStreams('series/kitsu:45857:2', deps, site)
  expect(streams.map((s) => [s.title, s.details, s.url])).toEqual([
    ['Jujutsu Kaisen 2nd Season - Episódio 2', ['Legendado · 1080p', 'No site: Jujutsu Kaisen, temporada 2, episódio 2'], 'https://s.test/2/2#1080'],
    ['Jujutsu Kaisen 2nd Season - Episódio 2', ['Legendado · 360p', 'No site: Jujutsu Kaisen, temporada 2, episódio 2'], 'https://s.test/2/2#360'],
  ])
})

it('filme: a página própria do filme; página de série só se tiver um episódio só', async () => {
  const { deps } = fakeSite({}, KITSU)
  const film = tiny([{ url: 'https://s.test/filme', title: 'Jujutsu Kaisen 0', movie: true }], [])
  expect((await siteStreams('movie/kitsu:44212', deps, film)).map((s) => [s.title, s.url])).toEqual([
    ['Jujutsu Kaisen 0', 'https://s.test/filme#1080'],
    ['Jujutsu Kaisen 0', 'https://s.test/filme#360'],
  ])
  const one = tiny([{ url: 'https://s.test/a', title: 'Jujutsu Kaisen 0' }], eps([1, 1]))
  expect((await siteStreams('movie/kitsu:44212', deps, one)).map((s) => s.url)).toEqual(['https://s.test/1/1#1080', 'https://s.test/1/1#360'])
  const series = tiny([{ url: 'https://s.test/a', title: 'Jujutsu Kaisen 0' }], eps([1, 1], [1, 2]))
  expect(await siteStreams('movie/kitsu:44212', deps, series)).toEqual([])
})

it('pedido que não é de anime do Kitsu não vai ao site', async () => {
  const { deps, asked } = fakeSite({}, KITSU)
  const site = tiny([], [])
  expect(await siteStreams('series/tt0903747:1:1', deps, site)).toEqual([])
  expect(asked).toEqual([])
  expect(site.opened).toEqual([])
})

import { expect, it } from 'vitest'
import { fonte } from './animeq'
import { BLOGGER_REMOVED, bloggerPage, fakeSite, googleVideo, KITSU } from './fake-site'

const SITE = 'https://animeq.cloud'
const SECOND = 'https://animesdrive.cloud'
const THIRD = 'https://animesonline.cloud'

// Recortes de respostas reais do site (2026-12-25); os tokens do Blogger foram encurtados.

const result = (path: string, title: string, kind: 'tvshows' | 'movies', text: string) =>
  `<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"><a href="${SITE}/${path}"><img src="${SITE}/wp-content/uploads/2025/12/v1QcGlOMSiRWawyGWNHYULToOjL-150x150.jpg" alt="${title}" /><span class="${kind}">${kind === 'movies' ? 'Movie' : 'TV'}</span></a></div></div><div class="details"><div class="title"><a href="${SITE}/${path}">${title}</a></div><div class="meta"><span class="rating">IMDb 8.6</span><span class="year">2023</span></div><div class="contenido"><p>${text}</p></div></div></article></div>`

const SEARCH_JJK = `<div class="search-page">
${result('filme/jujutsu-kaisen-0-o-filme-dublado', 'Jujutsu Kaisen 0: O Filme Dublado', 'movies', 'Título Alternativo: Jujutsu Kaisen 0: O Filme Dublado, 劇場版 呪術廻戦 0 Sinopse: Quando Yuta Okkotsu era pequeno, sua amiga Rika Orimoto morreu num ...')}
${result('filme/jujutsu-kaisen-0-o-filme', 'Jujutsu Kaisen 0: O Filme', 'movies', 'Título Alternativo: Jujutsu Kaisen 0: O Filme , 劇場版 呪術廻戦 0 Sinopse: Quando Yuta Okkotsu era pequeno, sua amiga Rika Orimoto morreu num acidente ...')}
${result('filme/jujutsu-kaisen-hidden-inventory-premature-death-the-movie', 'JUJUTSU KAISEN: Hidden Inventory / Premature Death &#8211; The Movie', 'movies', 'Título Alternativo: JUJUTSU KAISEN: Hidden Inventory / Premature Death – The Movie , Jujutsu Kaisen: Kaigyoku/Gyokusetsu Sinopse: Gojo e Geto devem ...')}
${result('anime/jujutsu-kaisen-2-dublado', 'Jujutsu Kaisen 2 Dublado', 'tvshows', 'Título Alternativo: Jujutsu Kaisen 2nd Season Dublado, Jujutsu Kaisen Season 2 Dublado, Jujutsu Kaisen 2 Dublado, Jujutsu Kaisen: Shibuya Incident Arc Dublado Sinopse: Em 2006, Satoru Gojou e ...')}
${result('anime/jujutsu-kaisen-2', 'Jujutsu Kaisen 2', 'tvshows', 'Título Alternativo: Jujutsu Kaisen 2nd Season, Jujutsu Kaisen Season 2, Jujutsu Kaisen: Kaigyoku Gyokusetsu, Jujutsu Kaisen: Shibuya Incident Arc Sinopse: Em 2006, Satoru Gojou e Suguru Getou, ...')}
${result('anime/jujutsu-kaisen-dublado', 'Jujutsu Kaisen Dublado', 'tvshows', 'Título Alternativo: Jujutsu Kaisen Dublado, Jujutsu Kaisen: Batalha de Feiticeiros Dublado, Sorcery Fight Dublado, JJK Dublado, 呪術廻戦 Sinopse: Sofrimento, arrependimento, vergonha: os sentimentos ...')}
${result('anime/jujutsu-kaisen', 'Jujutsu Kaisen', 'tvshows', 'Título Alternativo: Jujutsu Kaisen, Jujutsu Kaisen: Batalha de Feiticeiros, Sorcery Fight, JJK, 呪術廻戦 Sinopse: Sofrimento, arrependimento, vergonha: os sentimentos negativos dos humanos tornam-se ...')}
</div>`

// o site escreve "Friere" (sem o n): o anime só é reconhecido pelos nomes alternativos, ou pelo "– Todos os Episódios"
const SEARCH_FRIEREN = `<div class="search-page">
${result('anime/frieren-beyond-journeys-end', 'Sousou no Frieren &#8211; Todos os Episódios', 'tvshows', 'Após uma missão de 10 anos ao lado do herói Himmel e seu grupo, a poderosa maga Frieren derrotou o Rei Demônio e trouxe paz ao reino. Como uma elfa, ...')}
${result('anime/sousou-no-friere-2', 'Sousou no Friere 2', 'tvshows', 'Título Alternativo: Frieren at the Funeral 2, Frieren The Slayer 2, 葬送のフリーレン 2, Frieren: Beyond Journey&#8217;s End 2 Sinopse: Segunda temporada de Sousou no Frieren. Com o passar dos anos, ...')}
${result('anime/sousou-no-friere-dublado', 'Sousou no Friere Dublado', 'tvshows', 'Título Alternativo: Frieren at the Funeral, Frieren The Slayer, 葬送のフリーレン, Frieren: Beyond Journey&#8217;s End Sinopse: Durante a jornada de uma década para derrotar o Rei Demônio, os membros do ...')}
</div>`

const SEARCH_ONE_PIECE = `<div class="search-page">\n${result('anime/one-piece', 'One Piece', 'tvshows', 'Título Alternativo: One Piece, OP Sinopse: Monkey D. Luffy ...')}\n</div>`

const card = (slug: string, n: string) =>
  `<div class='episode-card' data-episode-number='${n}' data-episode-title='Episódio ${n} - Ryomen Sukuna'><a href='${SITE}/episodio/${slug}'><img data-perfmatters-preload src="${SITE}/wp-content/uploads/2025/12/3wymoL9HYpllpFrcD8VCvemktGg-300x170.jpg" alt="Jujutsu Kaisen - Episódio ${n}" class="episode-thumbnail" fetchpriority="high"></a><div class='episode-info'><span class='episode-label'>Jujutsu Kaisen</span><h3 class='episode-title'><a href='${SITE}/episodio/${slug}'>Episódio ${n} - Ryomen Sukuna</a></h3></div><a href='${SITE}/episodio/${slug}' class='episode-mini-number' hidden aria-label='Assistir episódio ${n}'>${n}</a></div>`

const season = (number: string, cards: string[]) =>
  `<div class='se-c'><div class='se-q'><span class='se-t'>${number}</span><span class='title'>Temporada ${number} <i>Oct. 03, 2020</i></span></div><div class='se-a' style="display:block"><div class='episodios-grid'>\n${cards.join('\n')}\n</div></div></div>`

const anime = (title: string, ...seasons: string[]) => `<h1 itemprop="name">${title}</h1>\n<div id='seasons'>\n${seasons.join('\n')}\n</div>`

// a página legendada traz o 16 duas vezes, e o segundo aponta para o dublado: vale o primeiro
const ANIME_JJK = anime(
  'Jujutsu Kaisen',
  season('1', [card('jujutsu-kaisen-episodio-01', '1'), card('jujutsu-kaisen-episodio-16', '16'), card('jujutsu-kaisen-dublado-episodio-16', '16')]),
)
const ANIME_ONE_PIECE = anime(
  'One Piece',
  season('ep', [card('one-piece-episodio-1108-5', '1108-5')]),
  season('1', [card('one-piece-episodio-01', '01'), card('one-piece-episodio-61', '61')]),
  season('22', [card('one-piece-episodio-1108', '1108'), card('one-piece-episodio-1180', '1180')]),
)
const ANIME_EMPTY = `<h1 itemprop="name">Sousou no Friere 2</h1>\n<div id='episodes' class='sbox fixidtab'><div class='episodes-header'><h2>Total de Episódios (0)</h2></div><div id='serie_contenido'><div id='seasons'><div class='none'>Ainda não há episódios nesta temporada.</div></div></div></div>`

const iframe = (n: number, src: string, title: string) =>
  `<div class="animeq-player__source" data-animeq-source="${n}" hidden > <div class="animeq-player__media animeq-player__media--iframe"> <iframe class="animeq-player__iframe" src="${src}" data-animeq-frame frameborder="0" scrolling="no" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin" title="${title}" ></iframe> </div> </div>`
const video = (n: number, src: string) =>
  `<div class="animeq-player__source" data-animeq-source="${n}" hidden > <div class="animeq-player__media animeq-player__media--video"> <video class="animeq-player__video" controls playsinline preload="metadata" controlsList="nodownload" data-post-id="56800" > <source src="${src}" type="video/mp4"> Seu navegador não suporta vídeo HTML5. </video> </div> </div>`
const videojs = (n: number, src: string, title: string) =>
  `<div class="animeq-player__source" data-animeq-source="${n}" hidden > <div class="animeq-player__media animeq-player__media--videojs"> <div class="animeq-player__videojs-host" data-animeq-videojs-host data-video-src="${src}" data-video-title="${title}" ></div> </div> </div>`
const button = (n: number, name: string) =>
  `<button type="button" class="animeq-player__server" data-animeq-switch="${n}" data-source-name="${name}" role="tab" aria-selected="false" > <span class="animeq-player__play" aria-hidden="true">▶</span> <span>${name}</span> </button>`
const player = (sources: string[], buttons: string[]) =>
  `<section id="animeq-player-56800-4262" class="animeq-player" data-animeq-player data-post-id="56800" data-post-title="Jujutsu Kaisen Episódio 01" aria-label="Reprodutor de vídeo" > <div class="animeq-player__stage"> ${sources.join(' ')} <span class="animeq-player__toast" data-animeq-toast aria-live="polite"></span> </div> <div class="animeq-player__meta"> <div class="animeq-player__servers" role="tablist" aria-label="Fontes de vídeo"> ${buttons.join(' ')} </div> <div class="animeq-player__status"> <span data-animeq-language>Japonês</span> </div> </div> </section>`

const SUB = 'https://www.blogger.com/video.g?token=AD6v5dwxLPysZVT8'
const DUB = 'https://www.blogger.com/video.g?token=AD6v5dzDUBLADOx1'
const OP = 'https://www.blogger.com/video.g?token=AD6v5dymJYj7YWru'

/** Jujutsu Kaisen ep. 1: Blogger, um mp4 de servidor que entrega uns arquivos e outros não, e dois players que saíram do ar */
const EPISODE_JJK = (blogger: string) =>
  player(
    [
      iframe(0, blogger, 'SD / HD'),
      video(1, 'https://mangas.cloud/Animes/Letra-J/Jujutsu%20Kaisen/01.mp4'),
      iframe(2, 'https://animeshd.cloud/#powtby', 'FHD'),
      iframe(3, 'https://animes.strp2p.com/#3uvdcn', 'FHD'),
    ],
    [button(0, 'SD / HD'), button(1, 'FullHD / HLS'), button(2, 'FHD'), button(3, 'FHD')],
  )

/** Jujutsu Kaisen 2 ep. 1 legendado: o iframe é uma página de fora com o vídeo do Blogger no endereço */
const EPISODE_WRAPPED = player(
  [iframe(0, `https://eos.feralhosting.com/inazu/cdn/index.php?link=${SUB}`, 'SD / HD'), iframe(1, 'https://animeshd.cloud/#hk1aji', 'FHD')],
  [button(0, 'SD / HD'), button(1, 'FHD')],
)

/** Jujutsu Kaisen 2 ep. 1 dublado: além do Blogger, um mp4 num servidor que não é dos conhecidos (e não responde) */
const EPISODE_UNKNOWN_SERVER = player(
  [iframe(0, DUB, 'Mobile / Celular'), video(1, 'https://tityos.feralhosting.com/kkurodax/J/Jujutsu-Kaisen-2/Dub/01.mp4')],
  [button(0, 'Mobile / Celular'), button(1, 'FullHD / HLS')],
)

/** One Piece 1180: mp4 direto nas duas formas (<source> e data-video-src) e o Blogger no meio */
const EPISODE_ONE_PIECE = player(
  [
    video(0, 'https://animes.click/CDN/Midia/Letra-O/One-Piece/1180.mp4'),
    iframe(1, OP, 'HD'),
    videojs(2, 'https://aniplay.online/Midias/Animes/Letra-O/One-Piece/1180.mp4', 'FHD'),
  ],
  [button(0, 'SD'), button(1, 'HD'), button(2, 'FHD')],
)

/** Frieren ep. 1: o mp4 do animeflix.blog toca sem dizer de onde veio */
const EPISODE_FRIEREN = player(
  [iframe(0, SUB, 'Mobile / Celular'), video(1, 'https://animeflix.blog/Animes/Letra-S/Sousou%20no%20Frieren/01.mp4'), iframe(2, 'https://animeshd.cloud/#9reqv3', 'FHD')],
  [button(0, 'Mobile / Celular'), button(1, 'FullHD / HLS'), button(2, 'FHD')],
)

const FILM = (post: number) =>
  `<h1>Jujutsu Kaisen 0: O Filme</h1>\n<p>Título Alternativo: Jujutsu Kaisen 0: O Filme , 劇場版 呪術廻戦 0</p>\n<ul id='playeroptionsul' class='ajax_mode'><li id='player-option-trailer' class='dooplay_player_option' data-post='${post}' data-type='movie' data-nume='trailer'><i class='fas fa-play-circle'></i><span class='title'>Watch trailer</span><span class='flag'><i class='yt fab fa-youtube'></i></span><span class='loader'></span></li><li id='player-option-1' class='dooplay_player_option' data-type='movie' data-post='${post}' data-nume='1'><i class='fas fa-play-circle'></i><span class='title'>FullHD / HLS</span><span class='loader'></span></li><li id='player-option-2' class='dooplay_player_option' data-type='movie' data-post='${post}' data-nume='2'><i class='fas fa-play-circle'></i><span class='title'>FHD</span><span class='loader'></span></li><li id='player-option-3' class='dooplay_player_option' data-type='movie' data-post='${post}' data-nume='3'><i class='fas fa-play-circle'></i><span class='title'>FHD</span><span class='loader'></span></li></ul>`

const FILM_MP4 = 'https://aniplay.online/Midias/Animes/Letra-J/Jujutsu-Kaisen-0-O-Filme/01.mp4'

/** as páginas do site num dos três endereços (é o mesmo site: só muda o domínio) */
const at = (origin: string): Record<string, string | Error> => ({
  [`${origin}/?s=`]: '<div class="search-page">\n</div>',
  [`${origin}/?s=Jujutsu%20Kaisen`]: SEARCH_JJK.split(SITE).join(origin),
  [`${origin}/?s=Sousou%20no%20Frieren`]: SEARCH_FRIEREN.split(SITE).join(origin),
  [`${origin}/?s=One%20Piece`]: SEARCH_ONE_PIECE.split(SITE).join(origin),
  [`${origin}/anime/jujutsu-kaisen`]: ANIME_JJK.split(SITE).join(origin),
  [`${origin}/anime/jujutsu-kaisen-dublado`]: anime('Jujutsu Kaisen Dublado', season('1', [card('jujutsu-kaisen-dublado-episodio-01', '01')])).split(SITE).join(origin),
  [`${origin}/anime/jujutsu-kaisen-2`]: anime('Jujutsu Kaisen 2', season('1', [card('jujutsu-kaisen-2-episodio-01', '01')])).split(SITE).join(origin),
  [`${origin}/anime/jujutsu-kaisen-2-dublado`]: anime('Jujutsu Kaisen 2 Dublado', season('1', [card('jujutsu-kaisen-2-dublado-episodio-01', '01')])).split(SITE).join(origin),
  [`${origin}/anime/one-piece`]: ANIME_ONE_PIECE.split(SITE).join(origin),
  [`${origin}/anime/frieren-beyond-journeys-end`]: anime('Sousou no Frieren – Todos os Episódios', season('1', [card('frieren-beyond-journeys-end-episodio-01', '1')])).split(SITE).join(origin),
  [`${origin}/anime/sousou-no-friere-dublado`]: ANIME_EMPTY,
  [`${origin}/episodio/jujutsu-kaisen-episodio-01`]: EPISODE_JJK(SUB),
  [`${origin}/episodio/jujutsu-kaisen-episodio-16`]: EPISODE_JJK(SUB),
  [`${origin}/episodio/jujutsu-kaisen-dublado-episodio-01`]: EPISODE_JJK(DUB),
  [`${origin}/episodio/jujutsu-kaisen-2-episodio-01`]: EPISODE_WRAPPED,
  [`${origin}/episodio/jujutsu-kaisen-2-dublado-episodio-01`]: EPISODE_UNKNOWN_SERVER,
  [`${origin}/episodio/one-piece-episodio-1180`]: EPISODE_ONE_PIECE,
  [`${origin}/episodio/frieren-beyond-journeys-end-episodio-01`]: EPISODE_FRIEREN,
  [`${origin}/filme/jujutsu-kaisen-0-o-filme`]: FILM(60479),
  [`${origin}/filme/jujutsu-kaisen-0-o-filme-dublado`]: FILM(60480),
  [`${origin}/wp-json/dooplayer/v2/60479/movie/1`]: `{"embed_url":"https:\\/\\/animeq.cloud\\/jwplayer?source=${encodeURIComponent(FILM_MP4)}&id=60479&type=mp4","type":"mp4"}`,
  [`${origin}/wp-json/dooplayer/v2/60479/movie/2`]: '{"embed_url":"https:\\/\\/animeshd.cloud\\/#kjovtj","type":"iframe"}',
  [`${origin}/wp-json/dooplayer/v2/60479/movie/3`]: '{"embed_url":"https:\\/\\/animes.strp2p.com\\/#wkquct","type":"iframe"}',
  [`${origin}/wp-json/dooplayer/v2/60480/movie/1`]: `{"embed_url":"https:\\/\\/www.blogger.com\\/video.g?token=AD6v5dzDUBLADOx1","type":"iframe"}`,
})

const pages = (more: Record<string, string | Error> = {}) => ({
  ...at(SITE),
  [SUB]: bloggerPage('sub'),
  [DUB]: bloggerPage('dub', [18]),
  [OP]: bloggerPage('op'),
  ...more,
})

it('é a fonte "AnimeQ" da lista de add-ons', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.animeq', name: 'AnimeQ', base: 'vistream://animeq' })
  expect(fonte.about).toMatch(/dublados e legendados/)
})

const SHAKY = (dub: boolean) => ({
  addon: 'AnimeQ',
  title: 'Jujutsu Kaisen - Episódio 1',
  details: [dub ? 'Dublado' : 'Legendado', 'Servidor instável: pode não abrir'],
  url: 'https://mangas.cloud/Animes/Letra-J/Jujutsu%20Kaisen/01.mp4',
  referer: 'https://animeq.cloud/',
})

it('episódio: dublado e legendado são animes à parte; players mortos ficam de fora, e o servidor instável vai por último, avisado', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:42765:1', deps)).toEqual([
    { addon: 'AnimeQ', title: 'Jujutsu Kaisen - Episódio 1', details: ['Dublado · 360p'], url: googleVideo('dub', 18), resolution: 360, ua: 'ViStream' },
    SHAKY(true),
    { addon: 'AnimeQ', title: 'Jujutsu Kaisen - Episódio 1', details: ['Legendado · 720p'], url: googleVideo('sub', 22), resolution: 720, ua: 'ViStream' },
    { addon: 'AnimeQ', title: 'Jujutsu Kaisen - Episódio 1', details: ['Legendado · 360p'], url: googleVideo('sub', 18), resolution: 360, ua: 'ViStream' },
    SHAKY(false),
  ])
  // uma busca, duas páginas de anime, duas de episódio e dois vídeos do Blogger; nenhum vídeo é baixado
  expect(asked).toHaveLength(7)
  expect(asked.some((u) => /\.mp4|animeshd|strp2p/.test(u))).toBe(false)
  // as páginas da 2ª temporada e os filmes de nome parecido não são abertos
  expect(asked.some((u) => u.includes('jujutsu-kaisen-2') || u.includes('/filme/'))).toBe(false)
})

it('o número repetido na lista (o segundo aponta para o dublado): vale o primeiro', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  const streams = await fonte.streams('series/kitsu:42765:16', deps)
  expect(streams.map((s) => s.details[0])).toEqual(['Legendado · 720p', 'Legendado · 360p', 'Legendado'])
  expect(asked).toContain(`${SITE}/episodio/jujutsu-kaisen-episodio-16`)
  expect(asked).not.toContain(`${SITE}/episodio/jujutsu-kaisen-dublado-episodio-16`)
})

it('temporada seguinte: é um anime à parte no site; Blogger embrulhado numa página de fora vale, servidor desconhecido não', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  const streams = await fonte.streams('series/kitsu:45857:1', deps)
  expect(streams.map((s) => [s.title, s.details])).toEqual([
    ['Jujutsu Kaisen 2nd Season - Episódio 1', ['Dublado · 360p']],
    ['Jujutsu Kaisen 2nd Season - Episódio 1', ['Legendado · 720p']],
    ['Jujutsu Kaisen 2nd Season - Episódio 1', ['Legendado · 360p']],
  ])
  expect(asked).toContain(`${SITE}/episodio/jujutsu-kaisen-2-episodio-01`)
  expect(asked).toContain(`${SITE}/episodio/jujutsu-kaisen-2-dublado-episodio-01`)
  expect(asked).not.toContain(`${SITE}/anime/jujutsu-kaisen`)
  // só o site e o Blogger são abertos: nem a página de fora, nem o vídeo
  expect(asked.some((u) => u.includes('feralhosting'))).toBe(false)
})

it('mp4 direto: cada servidor com o que exige para tocar; contagem corrida vale o número', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:12:1180', deps)).toEqual([
    {
      addon: 'AnimeQ',
      title: 'One Piece - Episódio 1180',
      details: ['Legendado · 1080p'],
      url: 'https://aniplay.online/Midias/Animes/Letra-O/One-Piece/1180.mp4',
      resolution: 1080,
      referer: 'https://animeq.cloud/',
    },
    // a opção que o site chama de "SD" é 720p (medido no arquivo)
    {
      addon: 'AnimeQ',
      title: 'One Piece - Episódio 1180',
      details: ['Legendado · 720p'],
      url: 'https://animes.click/CDN/Midia/Letra-O/One-Piece/1180.mp4',
      resolution: 720,
      referer: 'https://animeq.cloud/',
    },
    { addon: 'AnimeQ', title: 'One Piece - Episódio 1180', details: ['Legendado · 720p'], url: googleVideo('op', 22), resolution: 720, ua: 'ViStream' },
    { addon: 'AnimeQ', title: 'One Piece - Episódio 1180', details: ['Legendado · 360p'], url: googleVideo('op', 18), resolution: 360, ua: 'ViStream' },
  ])
  expect(asked.some((u) => u.includes('.mp4'))).toBe(false)
  // o especial "1108-5" não toma o lugar do episódio 1108
  expect(await fonte.streams('series/kitsu:12:1108', deps)).toEqual([])
  expect(asked).toContain(`${SITE}/episodio/one-piece-episodio-1108`)
})

it('reconhece o anime pelos nomes alternativos e pelo "– Todos os Episódios"; página sem episódios, nada', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:46474:1', deps)).toEqual([
    { addon: 'AnimeQ', title: 'Sousou no Frieren - Episódio 1', details: ['Legendado · 720p'], url: googleVideo('sub', 22), resolution: 720, ua: 'ViStream' },
    // a opção "FullHD / HLS" deste servidor é 720p (medido no arquivo), e ele entrega sem Referer
    {
      addon: 'AnimeQ',
      title: 'Sousou no Frieren - Episódio 1',
      details: ['Legendado · 720p'],
      url: 'https://animeflix.blog/Animes/Letra-S/Sousou%20no%20Frieren/01.mp4',
      resolution: 720,
    },
    { addon: 'AnimeQ', title: 'Sousou no Frieren - Episódio 1', details: ['Legendado · 360p'], url: googleVideo('sub', 18), resolution: 360, ua: 'ViStream' },
  ])
  expect(asked).toContain(`${SITE}/anime/sousou-no-friere-dublado`)
  expect(asked).not.toContain(`${SITE}/anime/sousou-no-friere-2`)
})

it('filme: a página em /filme/, perguntando ao site o player de cada opção', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('movie/kitsu:44212', deps)).toEqual([
    { addon: 'AnimeQ', title: 'Jujutsu Kaisen 0', details: ['Dublado · 360p'], url: googleVideo('dub', 18), resolution: 360, ua: 'ViStream' },
    { addon: 'AnimeQ', title: 'Jujutsu Kaisen 0', details: ['Legendado · 1080p'], url: FILM_MP4, resolution: 1080, referer: 'https://animeq.cloud/' },
  ])
  expect(asked).toContain(`${SITE}/wp-json/dooplayer/v2/60479/movie/3`)
  expect(asked.some((u) => u.includes('trailer') || u.includes('.mp4') || u.includes('/anime/'))).toBe(false)
})

it('vídeo que o Blogger apagou não vira versão', async () => {
  const { deps } = fakeSite(pages({ [SUB]: BLOGGER_REMOVED }), KITSU)
  expect((await fonte.streams('series/kitsu:42765:1', deps)).map((s) => s.details[0])).toEqual(['Dublado · 360p', 'Dublado', 'Legendado'])
})

it('o primeiro endereço do site falhou: segue no seguinte, que é o mesmo site', async () => {
  const down = new Error('O endereço respondeu com erro 521.')
  const { deps, asked } = fakeSite({ ...pages(), ...at(SECOND), [SITE]: down, [`${SITE}/?s=`]: down, [`${SITE}/?s=One%20Piece`]: down }, KITSU)
  const streams = await fonte.streams('series/kitsu:12:1180', deps)
  expect(streams.map((s) => [s.details[0], s.referer])).toEqual([
    ['Legendado · 1080p', 'https://animesdrive.cloud/'],
    ['Legendado · 720p', 'https://animesdrive.cloud/'],
    ['Legendado · 720p', undefined],
    ['Legendado · 360p', undefined],
  ])
  // só o primeiro pedido bate no endereço que caiu; os outros já vão direto ao seguinte
  expect(asked.slice(0, 4)).toEqual([`${SITE}/?s=One%20Piece`, `${SECOND}/?s=One%20Piece`, `${SECOND}/anime/one-piece`, `${SECOND}/episodio/one-piece-episodio-1180`])
  expect(asked.filter((u) => u.startsWith(SITE))).toHaveLength(1)
})

it('página que não existe (episódio que o site não tem) não é endereço fora do ar: não troca nem insiste', async () => {
  const { deps, asked } = fakeSite({ ...pages(), ...at(SECOND) }, KITSU)
  expect(await fonte.streams('series/kitsu:12:1108', deps)).toEqual([])
  expect(asked).toEqual([`${SITE}/?s=One%20Piece`, `${SITE}/anime/one-piece`, `${SITE}/episodio/one-piece-episodio-1108`])
})

it('os três endereços fora do ar: a fonte falha (não finge que o anime não existe)', async () => {
  const down = new Error('O endereço respondeu com erro 521.')
  const { deps, asked } = fakeSite({ [SITE]: down, [SECOND]: down, [THIRD]: down }, KITSU)
  await expect(fonte.streams('series/kitsu:12:1180', deps)).rejects.toThrow('521')
  expect(asked).toEqual([`${SITE}/?s=One%20Piece`, `${SECOND}/?s=One%20Piece`, `${THIRD}/?s=One%20Piece`])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const { deps, asked } = fakeSite(pages({ [`${SITE}/?s=Um%20Anime%20Qualquer`]: SEARCH_JJK }), KITSU)
  expect(await fonte.streams('series/kitsu:1:3', deps)).toEqual([])
  expect(asked.every((u) => u.startsWith(`${SITE}/?s=`))).toBe(true)
  expect(await fonte.streams('series/tt0903747:1:1', deps)).toEqual([])
})

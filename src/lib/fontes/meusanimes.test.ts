import { expect, it } from 'vitest'
import { fonte } from './meusanimes'
import { BLOGGER_REMOVED, bloggerPage, fakeSite, googleVideo, KITSU } from './fake-site'

const SITE = 'https://meusanimes.blog'
const PLAYER = 'https://serv01.meusdoramas.club/posts/get-video.php'

// Recortes de respostas reais do site (2026-12-25); os tokens do Blogger foram encurtados.

const result = (slug: string, title: string) =>
  `<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"> <a href="${SITE}/a/${slug}/"> <img src="${SITE}/wp-content/uploads/2025/04/coMNNwjHY4BZTqMIsklanMf2Wp7-150x150.jpg" alt="${title}" /> <span class="tvshows"> TV </span> </a></div></div><div class="details"><div class="title"> <a href="${SITE}/a/${slug}/">${title}</a></div><div class="meta"> <span class="rating">IMDb 8.585</span> <span class="year">2020</span></div><div class="contenido"><p>Assistir ${title}, Sofrimento, arrependimento, vergonha: os sentimentos negativos dos humanos tornam-se Maldições, causando terríveis acidentes ...</p></div></div></article></div>`

const search = (...items: string[]) =>
  `<div class="search-page"><div class="search_page_form"><form method="get" id="searchformpage" action="${SITE}"> <input type="text" placeholder="Search..." name="s" id="s" value="Jujutsu Kaisen"> <button type="submit"><span class="fas fa-search"></span></button></form></div>${items.join('')}</div></div>`

const SEARCH_JJK = search(
  result('jujutsu-kaisen-dublado', 'Jujutsu Kaisen Dublado'),
  result('jujutsu-kaisen', 'Jujutsu Kaisen'),
  result('jujutsu-kaisen-hidden-inventory-premature-death-the-movie', 'Jujutsu Kaisen Hidden Inventory Premature Death &#8211; The Movie'),
  result('jujutsu-kaisen-execution', 'Jujutsu Kaisen: Execution'),
)
const SEARCH_FRIEREN = search(result('sousou-no-frieren-dublado', 'Sousou no Frieren Dublado'), result('sousou-no-frieren', 'Sousou no Frieren'))

/** um episódio da lista, do jeito que o site escreve: "temporada - episódio" */
const li = (slug: string, s: number, n: number) =>
  `<li class='mark-${n}'><div class='imagen'></div><div class='numerando'>${s} - ${n}</div><div class='episodiotitle'><a href='${SITE}/e/${slug}-${s}-episodio-${n}/'>Episódio ${n}</a> <span class='date'>Oct. 03, 2020</span></div></li>`

const season = (slug: string, s: number, count: number) =>
  `<div class='se-c'><div class='se-q'><span class='se-t'>${s}</span><span class='title'>Temporada ${s} <i></i></span></div><div class='se-a'><ul class='episodios'>${Array.from({ length: count }, (_, i) => li(slug, s, i + 1)).join('')}</ul></div></div>`

const anime = (title: string, ...seasons: string[]) =>
  `<div class="sheader"><div class="data"><h1>${title} Online</h1><meta itemprop="name" content="${title}"></div></div>\n<div id='episodes' class='sbox fixidtab'><h2>Temporadas e Episodios</h2><div id='serie_contenido'><div id='seasons'>${seasons.join('')}</div></div></div>`

/** a página do episódio só diz ao player do site qual vídeo é: número no TMDB, temporada e episódio */
const episode = (tmdb: number, s: number, n: number, audio: string) =>
  `<div id="playex" class="player_sist "><div class="playex" class="player_sist fullplayer"><div id="option-2" class="play-box-iframe fixidtab"> <iframe src="https://serv01.meusdoramas.club/#/video/${tmdb}/${s}/${n}/" frameborder="0" scrolling="no" allowfullscreen> </iframe></div> <span class="qualidade"><i class='fas fa-arrow-alt-circle-right'></i> ${audio}</span></div></div>`

const video = (token: string) => `{"success":true,"videoUrl":"https:\\/\\/www.blogger.com\\/video.g?token=${token}"}`
const NOT_FOUND = '{"success":false,"message":"V\\u00eddeo n\\u00e3o encontrado"}'
const OTHER_PLAYER = '{"success":true,"videoUrl":"https:\\/\\/serv01.meusdoramas.club\\/e\\/?a=13110311\\/1\\/2\\/&b=13110311\\/1\\/1\\/&c=13110311\\/1\\/1\\/"}'

const SUB = 'https://www.blogger.com/video.g?token=AD6v5dxpyEy8kOTR'
const DUB = 'https://www.blogger.com/video.g?token=AD6v5dzDUBLADOx1'
const get = (tmdb: number, s: number, n: number) => `${PLAYER}?tmdb=${tmdb}&season_number=${s}&episode_number=${n}`

const pages = (more: Record<string, string | Error> = {}) => ({
  [`${SITE}/?s=`]: search(),
  [`${SITE}/?s=Jujutsu%20Kaisen`]: SEARCH_JJK,
  [`${SITE}/?s=Sousou%20no%20Frieren`]: SEARCH_FRIEREN,
  [`${SITE}/a/sousou-no-frieren/`]: anime('Sousou no Frieren', season('sousou-no-frieren', 1, 28), season('sousou-no-frieren', 2, 10)),
  [`${SITE}/a/sousou-no-frieren-dublado/`]: anime('Sousou no Frieren Dublado', season('sousou-no-frieren-dublado', 1, 28)),
  [`${SITE}/a/jujutsu-kaisen/`]: anime('Jujutsu Kaisen', season('jujutsu-kaisen', 1, 24), season('jujutsu-kaisen', 2, 23), season('jujutsu-kaisen', 3, 12)),
  [`${SITE}/a/jujutsu-kaisen-dublado/`]: anime('Jujutsu Kaisen Dublado', season('jujutsu-kaisen-dublado', 1, 24)),
  [`${SITE}/e/sousou-no-frieren-1-episodio-2/`]: episode(209867, 1, 2, 'Legendado'),
  [`${SITE}/e/sousou-no-frieren-dublado-1-episodio-2/`]: episode(209868, 1, 2, 'Dublado'),
  [`${SITE}/e/jujutsu-kaisen-2-episodio-1/`]: episode(95479, 2, 1, 'Legendado'),
  [get(209867, 1, 2)]: video('AD6v5dxpyEy8kOTR'),
  [get(209868, 1, 2)]: video('AD6v5dzDUBLADOx1'),
  [get(95479, 2, 1)]: video('AD6v5dxpyEy8kOTR'),
  [SUB]: bloggerPage('sub'),
  [DUB]: bloggerPage('dub', [18]),
  ...more,
})

it('é a fonte "Meus Animes" da lista de add-ons', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.meusanimes', name: 'Meus Animes', base: 'vistream://meusanimes' })
  expect(fonte.about).toMatch(/dublados e legendados/)
})

it('episódio: o dublado e o legendado são animes à parte; o player do site diz qual é o vídeo do Blogger', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:46474:2', deps)).toEqual([
    { addon: 'Meus Animes', title: 'Sousou no Frieren - Episódio 2', details: ['Dublado · 360p'], url: googleVideo('dub', 18), resolution: 360, ua: 'ViStream' },
    { addon: 'Meus Animes', title: 'Sousou no Frieren - Episódio 2', details: ['Legendado · 720p'], url: googleVideo('sub', 22), resolution: 720, ua: 'ViStream' },
    { addon: 'Meus Animes', title: 'Sousou no Frieren - Episódio 2', details: ['Legendado · 360p'], url: googleVideo('sub', 18), resolution: 360, ua: 'ViStream' },
  ])
  expect(asked[0]).toBe(`${SITE}/?s=Sousou%20no%20Frieren`)
  expect(asked).toContain(get(209867, 1, 2))
  expect(asked).toContain(get(209868, 1, 2))
  // uma busca, duas páginas de anime, duas de episódio, dois pedidos ao player e dois vídeos do Blogger
  expect(asked).toHaveLength(9)
})

it('temporada seguinte: está na página da primeira, com as temporadas do site e a conta recomeçando', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:45857:1', deps)).toEqual([
    {
      addon: 'Meus Animes',
      title: 'Jujutsu Kaisen 2nd Season - Episódio 1',
      details: ['Legendado · 720p', 'No site: Jujutsu Kaisen, temporada 2, episódio 1'],
      url: googleVideo('sub', 22),
      resolution: 720,
      ua: 'ViStream',
    },
    {
      addon: 'Meus Animes',
      title: 'Jujutsu Kaisen 2nd Season - Episódio 1',
      details: ['Legendado · 360p', 'No site: Jujutsu Kaisen, temporada 2, episódio 1'],
      url: googleVideo('sub', 18),
      resolution: 360,
      ua: 'ViStream',
    },
  ])
  expect(asked).toContain(get(95479, 2, 1))
  // a página dublada só tem a 1ª temporada: o 25º episódio não existe lá, e nada é aberto além dela
  expect(asked.filter((u) => u.includes('dublado'))).toEqual([`${SITE}/a/jujutsu-kaisen-dublado/`])
})

it('vídeo apagado, vídeo que o player não tem e player de terceiros: nada, sem derrubar o resto', async () => {
  const removed = fakeSite(pages({ [SUB]: BLOGGER_REMOVED }), KITSU)
  expect((await fonte.streams('series/kitsu:46474:2', removed.deps)).map((s) => s.details)).toEqual([['Dublado · 360p']])
  const missing = fakeSite(pages({ [get(209868, 1, 2)]: NOT_FOUND }), KITSU)
  expect((await fonte.streams('series/kitsu:46474:2', missing.deps)).map((s) => s.details)).toEqual([['Legendado · 720p'], ['Legendado · 360p']])
  const other = fakeSite(pages({ [get(209867, 1, 2)]: OTHER_PLAYER, [get(209868, 1, 2)]: '<html>erro</html>' }), KITSU)
  expect(await fonte.streams('series/kitsu:46474:2', other.deps)).toEqual([])
  // o endereço do player de terceiros não é aberto
  expect(other.asked.some((u) => u.includes('/e/?a='))).toBe(false)
})

it('só séries: filme não vai ao site', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('movie/kitsu:44212', deps)).toEqual([])
  expect(asked).toEqual([])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const { deps, asked } = fakeSite(pages({ [`${SITE}/?s=Um%20Anime%20Qualquer`]: SEARCH_JJK }), KITSU)
  expect(await fonte.streams('series/kitsu:1:3', deps)).toEqual([])
  expect(asked.every((u) => u.startsWith(`${SITE}/?s=`))).toBe(true)
  expect(await fonte.streams('series/tt0903747:1:1', deps)).toEqual([])
})

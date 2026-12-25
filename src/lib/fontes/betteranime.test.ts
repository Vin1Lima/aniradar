import { expect, it } from 'vitest'
import type { KitsuAnime } from '../../api/kitsu'
import { bloggerFromEmbed, fonte } from './betteranime'
import { BLOGGER_REMOVED, bloggerPage, fakeSite, googleVideo, KITSU } from './fake-site'

const SITE = 'https://betteranime.io'

// Recortes de respostas reais do site (2026-12-25); os tokens do Blogger foram encurtados.

const result = (slug: string, title: string) =>
  `<div class="result-item"><article><div class="image"><div class="thumbnail animation-2"><a href="${SITE}/animes/${slug}/"><img src="${SITE}/wp-content/uploads/2026/03/68892bfb35cfb-150x150.webp" alt="${title}" /><span class="tvshows">TV</span></a></div></div><div class="details"><div class="title"><a href="${SITE}/animes/${slug}/">${title}</a></div><div class="meta"><span class="year">2020</span></div><div class="contenido"><p>Entregando-se preguiçosamente a atividades paranormais infundadas com o Clube Oculto, o estudante do ensino médio Yuuji Itadori passa seus dias ...</p></div></div></article></div>`

const search = (...items: string[]) => `<div class="search-page">\n${items.join('\n')}\n</div>`

const SEARCH_JJK = search(result('jujutsu-kaisen-dublado', 'Jujutsu Kaisen Dublado'), result('jujutsu-kaisen', 'Jujutsu Kaisen'))
const SEARCH_FRIEREN = search(result('sousou-no-frieren-2-dublado', 'Sousou no Frieren 2 Dublado'), result('sousou-no-frieren', 'Sousou no Frieren'))
const SEARCH_ONE_PIECE = search(
  result('one-piece-dublado-online-hd', 'One Piece Dublado'),
  result('one-piece', 'One Piece'),
  result('one-piece-gyojin-tou-hen', 'One Piece: Gyojin Tou-hen'),
)

/** um episódio da lista, do jeito que o site escreve: o número só no texto do link */
const li = (slug: string, n: number, text = `${n} - Episódio`) =>
  `<li class='mark-${n}'><div class='imagen'><div class='contentImg' data-thumb='${SITE}/wp-content/uploads/2026/01/6889352c0c76e.webp' data-miniature-b64='L21pbmlhdHVyZXMv'><div class='coverImg'></div><img src='${SITE}/wp-content/uploads/2026/01/6889352c0c76e.webp'></div></div><div class='episodiotitle' style='padding-left: 110px'><a href='${SITE}/episodios/${slug}/'>${text}</a> <span class='timeAgo' data-time='2026-01-08T19:23:25+00:00'></span></div></li>`

const season = (number: number, date: string, items: string[]) =>
  `<div class='se-c'><div class='se-q'><span class='se-t'>${number}</span><span class='title'>Temporada ${number} <i>${date}</i></span></div><div class='se-a'><ul class='episodios'>\n${items.join('\n')}\n</ul></div></div>`

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const anime = (title: string, ...seasons: string[]) => `<h1>${title}</h1>\n<div id='seasons'>\n${seasons.join('\n')}\n</div>`

const ANIME_JJK = anime(
  'Jujutsu Kaisen',
  season(1, 'Jan. 01, 2020', range(1, 24).map((n) => li(`jujutsu-kaisen-episodio-${n}`, n))),
  season(2, 'Jan. 01, 2023', [li('jujutsu-kaisen-2-episodio-1', 1, '1 - Episódio - Inventario Oculto'), li('jujutsu-kaisen-2-episodio-2', 2)]),
)
const ANIME_JJK_DUB = anime(
  'Jujutsu Kaisen Dublado',
  season(1, 'Jan. 01, 2020', range(1, 24).map((n) => li(`jujutsu-kaisen-dublado-episodio-${n}`, n))),
  season(2, 'Jan. 01, 2023', [li('jujutsu-kaisen-2-dublado-episodio-1', 1)]),
)
/** a sujeira real da página de Frieren: duas "Temporada 1" com a mesma lista, a 1ª e a 2ª temporadas misturadas */
const FRIEREN_MIXED = [
  ...range(1, 10).flatMap((n) => [li(`sousou-no-frieren-episodio-${n}-2`, n), li(`sousou-no-frieren-episodio-${n}`, n)]),
  ...range(11, 28).map((n) => li(`sousou-no-frieren-episodio-${n}`, n)),
]
const ANIME_FRIEREN = anime('Sousou no Frieren', season(1, 'Jan. 01, 2026', FRIEREN_MIXED), season(1, 'Jan. 01, 2023', FRIEREN_MIXED))
const ANIME_ONE_PIECE = anime(
  'One Piece',
  season(1, 'Jan. 01, 1999', [li('one-piece-episodio-1', 1), li('one-piece-filler-50', 50, '50 - Filler - Usopp vs Daddy'), li('one-piece-episodio-1000', 1000)]),
)

const options = (post: number) =>
  `<ul id='playeroptionsul' class='ajax_mode'><li id='player-option-1' class='dooplay_player_option' data-type='tv' data-post='${post}' data-nume='1'><i class='fas fa-play-circle'></i><span class='title'>Blog</span><span class='loader'></span></li></ul>`

// o token do Blogger vem disfarçado: de trás para a frente, em base64 ("AD6v5dwxLPysZVT8aY8g" e "AD6v5dzDUBLADOx1")
const embed = (source: string, post: number) => `{"embed_url":"https:\\/\\/betteranime.io\\/jwplayer\\/?source=${source}&id=${post}&type=blogger","type":"blogger"}`
const SUB = 'https://www.blogger.com/video.g?token=AD6v5dwxLPysZVT8aY8g'
const DUB = 'https://www.blogger.com/video.g?token=AD6v5dzDUBLADOx1'

const pages = (more: Record<string, string | Error> = {}) => ({
  [`${SITE}/?s=`]: search(),
  [`${SITE}/?s=Jujutsu%20Kaisen`]: SEARCH_JJK,
  [`${SITE}/?s=Sousou%20no%20Frieren`]: SEARCH_FRIEREN,
  [`${SITE}/?s=One%20Piece`]: SEARCH_ONE_PIECE,
  [`${SITE}/animes/jujutsu-kaisen/`]: ANIME_JJK,
  [`${SITE}/animes/jujutsu-kaisen-dublado/`]: ANIME_JJK_DUB,
  [`${SITE}/animes/sousou-no-frieren/`]: ANIME_FRIEREN,
  [`${SITE}/animes/one-piece/`]: ANIME_ONE_PIECE,
  [`${SITE}/animes/one-piece-dublado-online-hd/`]: anime('One Piece Dublado', season(1, 'Jan. 01, 1999', [li('one-piece-dublado-episodio-1', 1)])),
  [`${SITE}/episodios/jujutsu-kaisen-episodio-1/`]: options(26612),
  [`${SITE}/episodios/jujutsu-kaisen-dublado-episodio-1/`]: options(30001),
  [`${SITE}/episodios/jujutsu-kaisen-2-episodio-1/`]: options(26612),
  [`${SITE}/episodios/jujutsu-kaisen-2-dublado-episodio-1/`]: options(30001),
  [`${SITE}/episodios/sousou-no-frieren-episodio-2/`]: options(26612),
  [`${SITE}/episodios/sousou-no-frieren-episodio-1-2/`]: options(26612),
  // a página só da 2ª temporada existe na busca, mas não lista episódio nenhum
  [`${SITE}/animes/sousou-no-frieren-2-dublado/`]: anime('Sousou no Frieren 2 Dublado'),
  [`${SITE}/episodios/one-piece-episodio-1000/`]: options(26612),
  [`${SITE}/wp-json/dooplayer/v2/26612/tv/1`]: embed('ZzhZYThUVlpzeVBMeHdkNXY2REE%3D', 26612),
  [`${SITE}/wp-json/dooplayer/v2/30001/tv/1`]: embed('MXhPREFMQlVEemQ1djZEQQ%3D%3D', 30001),
  [SUB]: bloggerPage('sub'),
  [DUB]: bloggerPage('dub', [18]),
  ...more,
})

it('é a fonte "BetterAnime" da lista de add-ons', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.betteranime', name: 'BetterAnime', base: 'vistream://betteranime' })
  expect(fonte.about).toMatch(/dublados e legendados/)
})

it('desfaz o disfarce do token do Blogger; o endereço em claro também serve', () => {
  expect(bloggerFromEmbed('https://betteranime.io/jwplayer/?source=ZzhZYThUVlpzeVBMeHdkNXY2REE%3D&id=26612&type=blogger')).toBe(SUB)
  expect(bloggerFromEmbed('https://betteranime.io/jwplayer/?source=https%3A%2F%2Fwww.blogger.com%2Fvideo.g%3Ftoken%3DAD6v5dwxLPysZVT8aY8g&id=26612&type=blogger')).toBe(SUB)
  expect(bloggerFromEmbed('https://www.blogger.com/video.g?token=AD6v5dwxLPysZVT8aY8g')).toBe(SUB)
  expect(bloggerFromEmbed('https://betteranime.io/jwplayer/?source=%25%25&id=1&type=blogger')).toBeNull()
  expect(bloggerFromEmbed('https://outro.test/embed/abc')).toBeNull()
})

it('episódio: o dublado e o legendado são animes à parte, cada um com as suas qualidades', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  expect(await fonte.streams('series/kitsu:42765:1', deps)).toEqual([
    { addon: 'BetterAnime', title: 'Jujutsu Kaisen - Episódio 1', details: ['Dublado · 360p'], url: googleVideo('dub', 18), resolution: 360, ua: 'ViStream' },
    { addon: 'BetterAnime', title: 'Jujutsu Kaisen - Episódio 1', details: ['Legendado · 720p'], url: googleVideo('sub', 22), resolution: 720, ua: 'ViStream' },
    { addon: 'BetterAnime', title: 'Jujutsu Kaisen - Episódio 1', details: ['Legendado · 360p'], url: googleVideo('sub', 18), resolution: 360, ua: 'ViStream' },
  ])
  expect(asked[0]).toBe(`${SITE}/?s=Jujutsu%20Kaisen`)
  expect(asked).toContain(`${SITE}/wp-json/dooplayer/v2/26612/tv/1`)
  expect(asked).toContain(`${SITE}/wp-json/dooplayer/v2/30001/tv/1`)
  // uma busca, duas páginas de anime, duas de episódio, dois players e dois vídeos do Blogger
  expect(asked).toHaveLength(9)
})

it('temporada seguinte: está na página da primeira, com a conta recomeçando', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  const streams = await fonte.streams('series/kitsu:45857:1', deps)
  expect(streams.map((s) => [s.title, s.details])).toEqual([
    ['Jujutsu Kaisen 2nd Season - Episódio 1', ['Dublado · 360p', 'No site: Jujutsu Kaisen Dublado, temporada 2, episódio 1']],
    ['Jujutsu Kaisen 2nd Season - Episódio 1', ['Legendado · 720p', 'No site: Jujutsu Kaisen, temporada 2, episódio 1']],
    ['Jujutsu Kaisen 2nd Season - Episódio 1', ['Legendado · 360p', 'No site: Jujutsu Kaisen, temporada 2, episódio 1']],
  ])
  expect(asked).toContain(`${SITE}/episodios/jujutsu-kaisen-2-episodio-1/`)
  expect(asked).toContain(`${SITE}/episodios/jujutsu-kaisen-2-dublado-episodio-1/`)
})

it('temporadas misturadas na mesma lista: o endereço do episódio diz de qual é', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  const streams = await fonte.streams('series/kitsu:46474:2', deps)
  expect(streams.map((s) => [s.title, s.details])).toEqual([
    ['Sousou no Frieren - Episódio 2', ['Legendado · 720p']],
    ['Sousou no Frieren - Episódio 2', ['Legendado · 360p']],
  ])
  expect(asked).toContain(`${SITE}/episodios/sousou-no-frieren-episodio-2/`)
  expect(asked).not.toContain(`${SITE}/episodios/sousou-no-frieren-episodio-2-2/`)
  // a página "2 Dublado" é de outra temporada: não é aberta
  expect(asked).not.toContain(`${SITE}/animes/sousou-no-frieren-2-dublado/`)
})

it('a página só da temporada não tem o episódio: vale a da primeira, onde as temporadas ficam juntas', async () => {
  const FRIEREN2: KitsuAnime = { id: '49240', titles: ['Sousou no Frieren 2nd Season'], episodes: 10, tv: true, prequel: '46474' }
  const { deps, asked } = fakeSite(pages(), [...KITSU, FRIEREN2])
  const streams = await fonte.streams('series/kitsu:49240:1', deps)
  expect(streams.map((s) => [s.title, s.details])).toEqual([
    ['Sousou no Frieren 2nd Season - Episódio 1', ['Legendado · 720p', 'No site: Sousou no Frieren, temporada 2, episódio 1']],
    ['Sousou no Frieren 2nd Season - Episódio 1', ['Legendado · 360p', 'No site: Sousou no Frieren, temporada 2, episódio 1']],
  ])
  expect(asked).toContain(`${SITE}/animes/sousou-no-frieren-2-dublado/`)
  expect(asked).toContain(`${SITE}/episodios/sousou-no-frieren-episodio-1-2/`)
  // a busca pelo mesmo nome não se repete
  expect(asked.filter((u) => u === `${SITE}/?s=Sousou%20no%20Frieren`)).toHaveLength(1)
})

it('contagem corrida (One Piece): vale o número do episódio', async () => {
  const { deps, asked } = fakeSite(pages(), KITSU)
  const streams = await fonte.streams('series/kitsu:12:1000', deps)
  // a página dublada não tem o 1000: fica só o legendado
  expect(streams.map((s) => s.details)).toEqual([['Legendado · 720p'], ['Legendado · 360p']])
  expect(asked).toContain(`${SITE}/episodios/one-piece-episodio-1000/`)
  expect(asked).not.toContain(`${SITE}/animes/one-piece-gyojin-tou-hen/`)
})

it('vídeo que o Blogger apagou não vira versão; página fora do ar não derruba a outra', async () => {
  const { deps } = fakeSite(pages({ [SUB]: BLOGGER_REMOVED }), KITSU)
  expect((await fonte.streams('series/kitsu:42765:1', deps)).map((s) => s.details)).toEqual([['Dublado · 360p']])
  const { deps: broken } = fakeSite(pages({ [`${SITE}/animes/jujutsu-kaisen-dublado/`]: new Error('O endereço respondeu com erro 500.') }), KITSU)
  expect((await fonte.streams('series/kitsu:42765:1', broken)).map((s) => s.details)).toEqual([['Legendado · 720p'], ['Legendado · 360p']])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const { deps, asked } = fakeSite(pages({ [`${SITE}/?s=Um%20Anime%20Qualquer`]: SEARCH_JJK }), KITSU)
  expect(await fonte.streams('series/kitsu:1:3', deps)).toEqual([])
  expect(await fonte.streams('movie/kitsu:44212', deps)).toEqual([])
  expect(asked.every((u) => u.startsWith(`${SITE}/?s=`))).toBe(true)
  expect(await fonte.streams('series/tt0903747:1:1', deps)).toEqual([])
})

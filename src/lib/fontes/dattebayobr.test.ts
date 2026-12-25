import { expect, it, vi } from 'vitest'
import type { KitsuAnime } from '../../api/kitsu'
import { fonte } from './dattebayobr'

const SITE = 'https://www.dattebayo-br.com'
const SIGNER = 'https://ads.animeyabu.net/?url='
const BUCKET = 'https://93b8425266e7d2c2320ee0df78b3c4b6.r2.cloudflarestorage.com'
/** o que o assinador devolve (recorte da resposta real, com a assinatura encurtada) */
const SIG = '?response-content-type=video%2Fmp4&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=335d99'
const SIGNED = `[{"ads":"OK","publicidade":"${SIG}"}]`

// Os recortes abaixo são das páginas reais (25/12/2026), só com o que a fonte lê.

/** um resultado da busca, como em /busca?busca=Jujutsu%20Kaisen */
const found = (title: string, path: string, count: string) => `<div class="ultimosAnimesHomeItem changeView">
 <a href="${SITE}${path}">
 <div class="ultimosAnimesHomeItemImg">
 <img src="${SITE}/media/categories/video/97aaa138b7e1d2050685104d5882673b494.webp">
 </div>
 <div class="ultimosAnimesHomeItemInfos">
 <div class="ultimosAnimesHomeItemInfosNome">
 ${title} </div>
 <div class="ultimosAnimesHomeItemTipo _tipo_Anime">
 </div>
 <div class="ultimosAnimesHomeItemQntEps">
 ${count} Episódios
 </div>
 </div>
 </a>
 <div class="postOverlay"></div>
</div>`

const results = (...items: string[]) => `<div class="tituloPage">
 <div class="mwidth">
 <h1>Resultados da busca: x</h1>
 </div>
</div>
<div class="mainContainer mwidth">
 <div class="aniContainer">
 ${items.join('\n')}
 </div>
<div class="letterBox">
 <div class="mwidth">
 <a href="/busca?busca=x&page=1">&laquo;</a>
 <a href="/busca?busca=x&page=1">1</a>
 <a href="/busca?busca=x&page=1">&raquo;</a>
 </div>
</div>`

const SEARCH_JJK = results(
  found('Jujutsu Kaisen', '/animes/2397211031d345808259e2b4185b86ccf1e0f967', '24/24'),
  found('Jujutsu Kaisen - Dublado', '/anime-dublado/f4d49e819b6ba22d1e8de9dcd070927de1768bcf', '24/24'),
  found('Jujutsu Kaisen 0 Movie', '/animes/5871e7f7a9fc01b7d604e921b6eb61d8c32d1f05', '01/01'),
  found('Jujutsu Kaisen 0 Movie - Dublado', '/anime-dublado/jujutsu-kaisen-0-movie-dublado1234', '01/01'),
  found('Jujutsu Kaisen 2nd Season', '/animes/1d821418d2a761291b0cbd21e7e2b370a86a391f', '23/23'),
  found('Jujutsu Kaisen 2nd Season - Dublado', '/anime-dublado/4a25394ba9151d09bd4b5a00ed507b055ad8c72a', '23/23'),
  found('Jujutsu Kaisen: Shimetsu Kaiyuu - Zenpen', '/animes/jujutsu-kaisen-shimetsu-kaiyuu-zenpen', '12/12'),
)

/** um episódio da página do anime */
const episode = (video: number, name: string, label: string) => `<div class="ultimosEpisodiosHomeItem">
 <a href="/videos/${video}" title="${name}">
 <div class="ultimosEpisodiosHomeItemImg">
 <img src="${SITE}/media/videos/tmb/${video}/1.jpg" onerror="this.onerror=null;this.src='/img/thumb-off.jpg';" alt="${name}" title="${name}">
 </div>
 <div class="ultimosEpisodiosHomeItemInfos">
 <div class="ultimosEpisodiosHomeItemInfosNome">
 ${name} </div>
 <div class="ultimosEpisodiosHomeItemInfosNum">
 ${label} </div>
 </div>
 <div class="lancaster_episodio_info_data">13/07/2023 às 14:11</div>
 <div class="postOverlay"></div>
 </a>
 </div>`

const animePage = (title: string, kind: string, episodes: string[]) => `<div class="tituloPage">
 <div class="mwidth">
 <h1>${title}</h1>
 </div>
</div>
<div class="mainSingle mwidth">
 <div class="aniInfosSingleNums">
 <div class="aniInfosSingleNumsItem">
 <b>Episódios</b> 23/23 </div>
 <div class="aniInfosSingleNumsItem">
 <b>Tipo</b> ${kind} </div>
 </div>
 <a href="https://myanimelist.net/anime/51009/" class="malLink mbottom" target="_BLANK" rel="nofollow">MyAnimeList</a>
<div class="aniContainer">
${episodes.join('\n')}
 </div>
<div class="letterBox">
 <div class="mwidth">
 <a href="${SITE}/animes/x/page/1">&laquo;</a>
 <a href="${SITE}/animes/x/page/1">1</a>
 <a href="${SITE}/animes/x/page/1">&raquo;</a>
 </div>
</div>`

const JJK2_PAGE = animePage('Jujutsu Kaisen 2nd Season', 'TV', [
  episode(272854, 'Jujutsu Kaisen 2nd Season ep 1', 'Episódio 01'),
  episode(273753, 'Jujutsu Kaisen 2nd Season ep 2', 'Episódio 02'),
  episode(274024, 'Jujutsu Kaisen 2nd Season ep 3', 'Episódio 03'),
])
const JJK2_DUB_PAGE = animePage('Jujutsu Kaisen 2nd Season - Dublado', 'TV', [
  episode(275239, 'Jujutsu Kaisen 2nd Season - Dublado ep 1', 'Episódio 01'),
  episode(275240, 'Jujutsu Kaisen 2nd Season - Dublado ep 2', 'Episódio 02'),
])

const player = (id: number, folder: string, video: number) => `<div class="playerContainer" id="${id}" ${id ? 'style="display: none"' : ''}>
<script type="text/javascript">
var ADS_URL = "https://widgets.outbrain.com/outbrain.js";
 var vdoname = ${video};
 $(document).on('ready', function() {
 var img = "${SITE}/media/videos/tmb/${video}/default.webp";
 var vid = '${BUCKET}/${folder}/${video}.mp4';
$.get(ADS_URL).then(function(data){
$.post('https://ads.animeyabu.net', {category:'client', type:'premium',ad:data}, function(response){
 var JSONArraya = $.parseJSON(response);
/* ...recortado... */
</script>
</div>`

/** a página de um vídeo: as abas de qualidade e um player por aba (recorte de /videos/273753) */
const videoPage = (video: number, tabs: [string, string][], players = tabs) => `<div class="AbasBox">
${tabs.map(([label], i) => `<div class="Aba${i ? '' : ' active'}" aba-type="${i}" data-target="${i}">${label}</div>`).join('\n')}
</div>
<script type="text/javascript" src="https://ajax.googleapis.com/ajax/libs/jquery/1.12.4/jquery.min.js"></script>
<div class="videoBox">
${players.map(([, folder], i) => player(i, folder, video)).join('\n')}
</div>`

const THREE: [string, string][] = [
  ['SD', 'ziphonec'],
  ['HD', 'z333'],
  ['FULLHD', 'zful'],
]

/** Um site de mentira: responde pelo começo do endereço (o mais comprido que casar) e guarda o que foi pedido. */
function site(pages: Record<string, string>) {
  const asked: { url: string; referer?: string }[] = []
  const getText = vi.fn(async (url: string, opts?: { referer?: string }) => {
    asked.push({ url, ...(opts?.referer ? { referer: opts.referer } : {}) })
    const key = Object.keys(pages)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0]
    if (key === undefined) throw new Error(`não esperado: ${url}`)
    return pages[key]
  })
  const getJson = vi.fn(async (url: string) => JSON.parse(await getText(url)) as unknown)
  return { getText, getJson, asked }
}

const kitsu = (list: KitsuAnime[]) => async (id: string) => {
  const hit = list.find((a) => a.id === id)
  if (!hit) throw new Error(`Kitsu sem ${id}`)
  return hit
}

const JJK2: KitsuAnime = { id: '45857', titles: ['Jujutsu Kaisen Season 2', 'Jujutsu Kaisen 2nd Season'], episodes: 23, tv: true, prequel: '42765' }
const JJK1: KitsuAnime = { id: '42765', titles: ['Jujutsu Kaisen'], episodes: 24, tv: true, prequel: '44212' }
const JJK0: KitsuAnime = { id: '44212', titles: ['Jujutsu Kaisen 0'], episodes: 1, tv: false, prequel: null }
const ONE_PIECE: KitsuAnime = { id: '12', titles: ['One Piece'], episodes: null, tv: true, prequel: null }

const signerUrl = (folder: string, video: number) => `${SIGNER}${encodeURIComponent(`${BUCKET}/${folder}/${video}.mp4`)}`

it('se apresenta como DattebayoBR na lista de fontes', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.dattebayobr', name: 'DattebayoBR', base: 'vistream://dattebayobr' })
  expect(fonte.about).toBe('Animes dublados e legendados, até 1080p.')
})

it('temporada com página própria: legendado e dublado, cada qualidade assinada, a melhor primeiro', async () => {
  const s = site({
    [`${SITE}/busca`]: SEARCH_JJK,
    [`${SITE}/animes/1d821418d2a761291b0cbd21e7e2b370a86a391f`]: JJK2_PAGE,
    [`${SITE}/anime-dublado/4a25394ba9151d09bd4b5a00ed507b055ad8c72a`]: JJK2_DUB_PAGE,
    [`${SITE}/videos/273753`]: videoPage(273753, THREE),
    // a dublada só tem as duas primeiras qualidades
    [`${SITE}/videos/275240`]: videoPage(275240, THREE.slice(0, 2)),
    [SIGNER]: SIGNED,
  })
  const streams = await fonte.streams('series/kitsu:45857:2', { ...s, anime: kitsu([JJK2, JJK1, JJK0]) })
  const title = 'Jujutsu Kaisen Season 2 - Episódio 2'
  expect(streams).toEqual([
    { addon: 'DattebayoBR', title, details: ['Legendado · 1080p'], url: `${BUCKET}/zful/273753.mp4${SIG}`, resolution: 1080 },
    { addon: 'DattebayoBR', title, details: ['Legendado · 720p'], url: `${BUCKET}/z333/273753.mp4${SIG}`, resolution: 720 },
    { addon: 'DattebayoBR', title, details: ['Legendado · SD'], url: `${BUCKET}/ziphonec/273753.mp4${SIG}` },
    { addon: 'DattebayoBR', title, details: ['Dublado · 720p'], url: `${BUCKET}/z333/275240.mp4${SIG}`, resolution: 720 },
    { addon: 'DattebayoBR', title, details: ['Dublado · SD'], url: `${BUCKET}/ziphonec/275240.mp4${SIG}` },
  ])
  // a busca vai pelo nome sem a temporada, e a página da 1ª temporada nem é aberta
  expect(s.asked[0]).toEqual({ url: `${SITE}/busca?busca=Jujutsu%20Kaisen&page=1` })
  expect(s.asked.some((a) => a.url.includes('2397211031d345808259e2b4185b86ccf1e0f967'))).toBe(false)
  // o assinador só responde a quem diz que veio do site
  const signed = s.asked.filter((a) => a.url.startsWith(SIGNER))
  expect(signed).toHaveLength(5)
  expect(signed.every((a) => a.referer === `${SITE}/`)).toBe(true)
  expect(signed.map((a) => a.url)).toContain(signerUrl('zful', 273753))
  // só o assinador leva a página de origem, e o vídeo nunca é baixado
  expect(s.asked.filter((a) => !a.url.startsWith(SIGNER)).every((a) => a.referer === undefined)).toBe(true)
  expect(s.asked.some((a) => a.url.startsWith(BUCKET))).toBe(false)
})

it('aba sem player e player sem aba não viram vídeo; qualidade que o assinador recusa fica de fora', async () => {
  // /videos/44892 tem as abas SD e HD e um terceiro player (zful) sem aba, que não existe
  const page = videoPage(44892, [['SD', 'ziphoneb'], ['HD', 'z222']], [['SD', 'ziphoneb'], ['HD', 'z222'], ['FULLHD', 'zful']])
  const s = site({
    [`${SITE}/busca`]: results(found('Kimi no Na wa.', '/animes/kimi-no-na-wa', '01/01'), found('Kimi no Na wa. - Dublado', '/anime-dublado/kimi-no-na-wa-dublado', '01/01')),
    [`${SITE}/animes/kimi-no-na-wa`]: animePage('Kimi no Na wa.', 'Filme', [episode(44892, 'Kimi no Na wa.', 'Episódio 01')]),
    [`${SITE}/anime-dublado/kimi-no-na-wa-dublado`]: animePage('Kimi no Na wa. - Dublado', 'Filme', [episode(44893, 'Kimi no Na wa. - Dublado', 'Episódio 01')]),
    [`${SITE}/videos/44892`]: page,
    [`${SITE}/videos/44893`]: videoPage(44893, [['HD', 'z222']]),
    [SIGNER]: SIGNED,
    // sem o Referer certo o assinador responde vazio: aqui, para o HD dublado
    [signerUrl('z222', 44893)]: '',
  })
  const anime = kitsu([{ id: '11614', titles: ['Kimi no Na wa.', 'Your Name.'], episodes: 1, tv: false, prequel: null }])
  const streams = await fonte.streams('movie/kitsu:11614', { ...s, anime })
  expect(streams).toEqual([
    { addon: 'DattebayoBR', title: 'Kimi no Na wa.', details: ['Legendado · 720p'], url: `${BUCKET}/z222/44892.mp4${SIG}`, resolution: 720 },
    { addon: 'DattebayoBR', title: 'Kimi no Na wa.', details: ['Legendado · SD'], url: `${BUCKET}/ziphoneb/44892.mp4${SIG}` },
  ])
  expect(s.asked.some((a) => a.url === signerUrl('zful', 44892))).toBe(false)
})

it('filme que o site escreve com "Movie" no nome: é o mesmo filme, dublado e legendado', async () => {
  const s = site({
    [`${SITE}/busca`]: SEARCH_JJK,
    [`${SITE}/animes/5871e7f7a9fc01b7d604e921b6eb61d8c32d1f05`]: animePage('Jujutsu Kaisen 0 Movie', 'Filme', [episode(215000, 'Jujutsu Kaisen 0 Movie', 'Episódio 01')]),
    [`${SITE}/anime-dublado/jujutsu-kaisen-0-movie-dublado1234`]: animePage('Jujutsu Kaisen 0 Movie - Dublado', 'Filme', [episode(215001, 'Jujutsu Kaisen 0 Movie - Dublado', 'Episódio 01')]),
    [`${SITE}/videos/215000`]: videoPage(215000, [['HD', 'z333']]),
    [`${SITE}/videos/215001`]: videoPage(215001, [['HD', 'z333']]),
    [SIGNER]: SIGNED,
  })
  const streams = await fonte.streams('movie/kitsu:44212', { ...s, anime: kitsu([JJK0]) })
  expect(streams.map((v) => [v.title, v.details[0], v.url])).toEqual([
    ['Jujutsu Kaisen 0', 'Legendado · 720p', `${BUCKET}/z333/215000.mp4${SIG}`],
    ['Jujutsu Kaisen 0', 'Dublado · 720p', `${BUCKET}/z333/215001.mp4${SIG}`],
  ])
  // a série de mesmo começo de nome não entra
  expect(s.asked.some((a) => a.url.includes('2397211031d345808259e2b4185b86ccf1e0f967'))).toBe(false)
})

it('série que não pede filme não cai no filme de nome parecido', async () => {
  const s = site({ [`${SITE}/busca`]: results(found('Jujutsu Kaisen 0 Movie', '/animes/5871e7f7a9fc01b7d604e921b6eb61d8c32d1f05', '01/01')) })
  const anime = kitsu([{ id: '9', titles: ['Jujutsu Kaisen 0'], episodes: 12, tv: true, prequel: null }])
  expect(await fonte.streams('series/kitsu:9:1', { ...s, anime })).toEqual([])
})

/** 24 episódios seguidos, como numa página de série longa */
const run = (first: number, videoOf: (n: number) => number) =>
  Array.from({ length: 24 }, (_, i) => episode(videoOf(first + i), `One Piece ep ${first + i}`, `Episódio ${first + i}`))

const OP = `${SITE}/animes/e1eaa4181415abd4e16cce073629ee329ebd3200`
const SEARCH_OP = results(
  found('Noroi no One Piece', '/animes/e8063c4d1dcd8f06d4d8c86d31c06e9a9f3dd177', '03/03'),
  found('One Piece', '/animes/e1eaa4181415abd4e16cce073629ee329ebd3200', '1082/????'),
  found('One Piece Movie 01', '/animes/one-piece-movie-1', '01/01'),
)

it('série longa: abre direto a página do episódio (24 por página)', async () => {
  const s = site({
    [`${SITE}/busca`]: SEARCH_OP,
    // a página 42 de verdade vai do 990 ao 1013
    [`${OP}/page/42`]: animePage('One Piece', 'TV', run(990, (n) => (n === 1000 ? 175309 : 150000 + n))),
    [`${SITE}/videos/175309`]: videoPage(175309, [['HD', 'z333']]),
    [SIGNER]: SIGNED,
  })
  const streams = await fonte.streams('series/kitsu:12:1000', { ...s, anime: kitsu([ONE_PIECE]) })
  expect(streams).toEqual([
    { addon: 'DattebayoBR', title: 'One Piece - Episódio 1000', details: ['Legendado · 720p'], url: `${BUCKET}/z333/175309.mp4${SIG}`, resolution: 720 },
  ])
  expect(s.asked.map((a) => a.url).filter((u) => u.startsWith(OP))).toEqual([`${OP}/page/42`])
})

it('série longa com a conta das páginas fora do lugar: olha a página e anda até a certa', async () => {
  const s = site({
    [`${SITE}/busca`]: SEARCH_OP,
    // pelo cálculo o 989 estaria na 42, mas faltam episódios no site e ele está na 41
    [`${OP}/page/42`]: animePage('One Piece', 'TV', run(990, (n) => 150000 + n)),
    [`${OP}/page/41`]: animePage('One Piece', 'TV', run(966, (n) => 150000 + n)),
    [`${SITE}/videos/150989`]: videoPage(150989, [['HD', 'z333']]),
    [SIGNER]: SIGNED,
  })
  const streams = await fonte.streams('series/kitsu:12:989', { ...s, anime: kitsu([ONE_PIECE]) })
  expect(streams.map((v) => v.url)).toEqual([`${BUCKET}/z333/150989.mp4${SIG}`])
  expect(s.asked.map((a) => a.url).filter((u) => u.startsWith(OP))).toEqual([`${OP}/page/42`, `${OP}/page/41`])
})

it('página depois do fim (vazia) volta uma; episódio que o site pulou não vira outro', async () => {
  const empty = animePage('One Piece', 'TV', [])
  const s = site({
    [`${SITE}/busca`]: SEARCH_OP,
    [`${OP}/page/46`]: empty,
    // a 45 termina no 1082; o 1083 ainda não saiu
    [`${OP}/page/45`]: animePage('One Piece', 'TV', run(1059, (n) => 150000 + n)),
  })
  expect(await fonte.streams('series/kitsu:12:1083', { ...s, anime: kitsu([ONE_PIECE]) })).toEqual([])
  expect(s.asked.map((a) => a.url).filter((u) => u.startsWith(OP))).toEqual([`${OP}/page/46`, `${OP}/page/45`])
})

it('primeira página é a própria página do anime; episódio que não está nela, nada', async () => {
  const s = site({
    [`${SITE}/busca`]: SEARCH_JJK,
    [`${SITE}/animes/1d821418d2a761291b0cbd21e7e2b370a86a391f`]: JJK2_PAGE,
    [`${SITE}/anime-dublado/4a25394ba9151d09bd4b5a00ed507b055ad8c72a`]: JJK2_DUB_PAGE,
  })
  expect(await fonte.streams('series/kitsu:45857:9', { ...s, anime: kitsu([JJK2, JJK1, JJK0]) })).toEqual([])
  expect(s.asked.map((a) => a.url)).toContain(`${SITE}/animes/1d821418d2a761291b0cbd21e7e2b370a86a391f`)
  expect(s.asked.some((a) => a.url.includes('/videos/'))).toBe(false)
})

it('página que tem menos episódios do que o pedido: vai direto ao fim dela, sem abrir páginas que não existem', async () => {
  const dub = `${SITE}/anime-dublado/7804b6bdda34932920657ba29e64025244f485c7`
  const s = site({
    [`${SITE}/busca`]: results(found('One Piece - Dublado', '/anime-dublado/7804b6bdda34932920657ba29e64025244f485c7', '849/??')),
    // 849 episódios são 36 páginas; a 37 é a folga para uma conta velha
    [`${dub}/page/37`]: animePage('One Piece - Dublado', 'TV', []),
    [`${dub}/page/36`]: animePage('One Piece - Dublado', 'TV', run(826, (n) => 300000 + n)),
  })
  expect(await fonte.streams('series/kitsu:12:1000', { ...s, anime: kitsu([ONE_PIECE]) })).toEqual([])
  expect(s.asked.map((a) => a.url).filter((u) => u.startsWith(dub))).toEqual([`${dub}/page/37`, `${dub}/page/36`])
})

it('página do vídeo sem player: nada; e a página dublada fora do ar não derruba a legendada', async () => {
  const pages = {
    [`${SITE}/busca`]: SEARCH_JJK,
    [`${SITE}/animes/1d821418d2a761291b0cbd21e7e2b370a86a391f`]: JJK2_PAGE,
    [`${SITE}/videos/273753`]: '<div class="AbasBox">\n</div>\n<div class="videoBox">\n</div>',
    [SIGNER]: SIGNED,
  }
  // a página dublada não está no site de mentira: o pedido dela falha
  expect(await fonte.streams('series/kitsu:45857:2', { ...site(pages), anime: kitsu([JJK2, JJK1, JJK0]) })).toEqual([])
  const ok = site({ ...pages, [`${SITE}/videos/273753`]: videoPage(273753, [['FULLHD', 'zful']]) })
  const streams = await fonte.streams('series/kitsu:45857:2', { ...ok, anime: kitsu([JJK2, JJK1, JJK0]) })
  expect(streams.map((v) => v.details[0])).toEqual(['Legendado · 1080p'])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const s = site({ [`${SITE}/busca`]: SEARCH_JJK })
  const anime = kitsu([{ id: '1', titles: ['Um Anime Qualquer'], episodes: 12, tv: true, prequel: null }])
  expect(await fonte.streams('series/kitsu:1:3', { ...s, anime })).toEqual([])
  expect(s.asked.every((a) => a.url.startsWith(`${SITE}/busca`))).toBe(true)
})

it('site que junta as temporadas na primeira: conta corrida, com o aviso de onde está no site', async () => {
  const s = site({
    [`${SITE}/busca`]: results(found('Jujutsu Kaisen', '/animes/2397211031d345808259e2b4185b86ccf1e0f967', '47/47')),
    [`${SITE}/animes/2397211031d345808259e2b4185b86ccf1e0f967/page/2`]: animePage('Jujutsu Kaisen', 'TV', [
      episode(900025, 'Jujutsu Kaisen ep 25', 'Episódio 25'),
      episode(900026, 'Jujutsu Kaisen ep 26', 'Episódio 26'),
    ]),
    [`${SITE}/videos/900026`]: videoPage(900026, [['HD', 'z333']]),
    [SIGNER]: SIGNED,
  })
  const streams = await fonte.streams('series/kitsu:45857:2', { ...s, anime: kitsu([JJK2, JJK1, JJK0]) })
  expect(streams).toEqual([
    {
      addon: 'DattebayoBR',
      title: 'Jujutsu Kaisen Season 2 - Episódio 2',
      details: ['Legendado · 720p', 'No site: Jujutsu Kaisen, episódio 26'],
      url: `${BUCKET}/z333/900026.mp4${SIG}`,
      resolution: 720,
    },
  ])
})

it('pedido que não é de anime do Kitsu não vai ao site', async () => {
  const s = site({})
  expect(await fonte.streams('series/tt0903747:1:1', { ...s, anime: kitsu([]) })).toEqual([])
  expect(s.getText).not.toHaveBeenCalled()
})

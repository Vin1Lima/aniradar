import { expect, it, vi } from 'vitest'
import type { KitsuAnime } from '../../api/kitsu'
import { fonte } from './donghuanosekai'

const SITE = 'https://donghuanosekai.com'
/** a página de onde sai a chave da busca */
const KEY_URL = `${SITE}/donghuas`
const SEARCH = `${SITE}/wp-json/site/search/`
const CDN = 'https://cdn-s02.star-wallpaper-4k.pictures/stream'

// Os recortes abaixo são das páginas reais (25/12/2026), só com o que a fonte lê.

/** qualquer página do site traz a chave da busca */
const KEY_PAGE = `<div class="menu_filter_box" data-secury="d01c3e1cc8" data-type-url="anime" data-limit="30"></div>
<script id="pesquisaAPI-js-extra">
var pAPI = {"api":"https://donghuanosekai.com/wp-json/site/search/","nonce":"4c4380bfaa","area":"#suggest-results","button":".search-button","more":"Ver todos resultados","mobile":"false"};
</script>`

/** a busca por "soul land": o site procura também nos outros nomes, e mistura as séries com atores */
const SEARCH_SOUL_LAND = `{"46345":{"title":"Douluo Dalu: Jiandao Chen Xin","url":"https:\\/\\/donghuanosekai.com\\/douluo-dalu-jiandao-chen-xin","img":"https:\\/\\/donghuanosekai.com\\/wp-content\\/uploads\\/2025\\/07\\/DD-filme-2025-capa-v3.webp","status":"Completed"},"27589":{"title":"Douluo Dalu 2: Peerless Tang Sect","url":"https:\\/\\/donghuanosekai.com\\/douluo-dalu-2-peerless-tang-sect","img":"https:\\/\\/donghuanosekai.com\\/wp-content\\/uploads\\/2023\\/07\\/DD2-destaque.jpg","status":"Ongoing"},"6202":{"title":"Douluo Continent (Dorama)","url":"https:\\/\\/donghuanosekai.com\\/douluo-continent","img":"https:\\/\\/donghuanosekai.com\\/wp-content\\/uploads\\/2021\\/02\\/XzL1q_4f.jpg","status":"Completed"},"719":{"title":"Douluo Dalu","url":"https:\\/\\/donghuanosekai.com\\/douluo-dalu","img":"https:\\/\\/donghuanosekai.com\\/wp-content\\/uploads\\/2020\\/04\\/DouluoDalu-capa.jpg","status":"Completed"}}`

const SEARCH_MO_DAO = `{"18926":{"title":"Dinghai Fusheng Lu","url":"https:\\/\\/donghuanosekai.com\\/dinghai-fusheng-lu","status":"Completed"},"11668":{"title":"Mo Dao Zu Shi - 3ª Temporada","url":"https:\\/\\/donghuanosekai.com\\/mo-dao-zu-shi-3a-temporada","status":"Completed"},"11657":{"title":"Mo Dao Zu Shi - 2ª Temporada","url":"https:\\/\\/donghuanosekai.com\\/mo-dao-zu-shi-2a-temporada","status":"Completed"},"11653":{"title":"Mo Dao Zu Shi - 1ª Temporada","url":"https:\\/\\/donghuanosekai.com\\/mo-dao-zu-shi-1a-temporada","status":"Completed"},"8522":{"title":"Scumbag System","url":"https:\\/\\/donghuanosekai.com\\/scumbag-system","status":"Completed"}}`

const NOTHING = '{"error":"no_posts","title":"Sem resultados"}'
const EXPIRED = '{"error":"no_verify_nonce","title":"Nada Encontrado"}'

/** um episódio da lista da página do donghua (os itens vêm colados, do mais novo para o mais velho) */
const item = (slug: string, title: string, label: string) =>
  `<div class="item"><a href="${SITE}/${slug}" title="Assistir ${title} – ${label}  Online em HD" alt="Assistir ${title} – ${label} Online em HD"><div class="view"><span>Assistido</span></div><div class="dados"><div class="title"><h3><span class="anime">${title}</span><span class="episode">${label}</span></h3></div><div class="data">junho 07, 2023</div></div></a></div>`

/** a página de um donghua: os dados, a lista de episódios e, depois dela, outros donghuas recomendados */
const seriesPage = (title: string, alt: string, kind: string, items: string[]) => `${KEY_PAGE}
<div class="dados">
                    <h1>${title}</h1>
                    <h2>Assista aos episódios completos de ${title}, baixar ${title} com legenda em português.</h2>
                    <ul class="b_flex b_wrap b_space_between">
                        ${alt ? `<li><b>Titulo Alternativo:</b> ${alt}</li>` : ''}
                        <li><b>Status:</b> Completo</li>
                        <li><b>Tipo:</b> ${kind}</li>
                        <li><b>Episódios:</b> 263</li> </ul> </div>
			    </div><div class="episode_list">${items.join('')}</div>        <div class="titleC"><h3><span>Donghuas</span> Recomendados</h3></div>
        <div class="sliderRecomendado b_flex b_wrap">
            <div class="itemE capa">
    <a href="${SITE}/ling-long-incarnation" title="Assistir Ling Long: Incarnation (1ª e 2ª Temporada) Online em HD">
        <div class="dados"><div class="title"><h3><span class="sxcd">Ling Long: Incarnation</span></h3></div></div></a></div>
<div class="item"><a href="${SITE}/outro-donghua-episodio-262" title="x"><div class="dados"><div class="title"><h3><span class="anime">Outro Donghua</span><span class="episode">Episódio 262</span></h3></div></div></a></div>`

const DOULUO = seriesPage('Douluo Dalu', 'Combat Continent, Soul Land, 斗罗大陆', 'ONA', [
  item('douluo-dalu-episodio-263-final', 'Douluo Dalu', 'Episódio 263'),
  item('douluo-dalu-episodio-262', 'Douluo Dalu', 'Episódio 262'),
  item('douluo-dalu-episodio-240-parte-2', 'Douluo Dalu', 'Episódio 240 (Parte 2)'),
  item('douluo-dalu-episodio-240-parte-1', 'Douluo Dalu', 'Episódio 240 (Parte 1)'),
  item('douluo-dalu-episodio-27', 'Douluo Dalu', 'Episódio 27'),
  item('douluo-dalu-episodio-02', 'Douluo Dalu', 'Episódio 02'),
  item('douluo-dalu-episodio-01', 'Douluo Dalu', 'Episódio 01'),
])
const FILM = seriesPage('Douluo Dalu: Jiandao Chen Xin', '斗罗大陆剧场版 剑道尘心, Soul Land - Sword Dao Chen Xin, Soul Land: Sword Master', 'Movie', [
  item('douluo-dalu-jiandao-chen-xin-o-filme', 'Douluo Dalu: Jiandao Chen Xin', 'Episódio Filme'),
])
const DOULUO2 = seriesPage(
  'Douluo Dalu 2: Peerless Tang Sect',
  '斗罗大陆Ⅱ绝世唐门, Douluo Dalu II: Jueshi Tangmen, The Unrivaled Tang Sect, Combat Continent II, Soul Land 2: Peerless Tang Sect, Doulou Dalu II: A Inigualável Seita Tang',
  'ONA',
  [
    item('douluo-dalu-2-peerless-tang-sect-episodio-01', 'Douluo Dalu 2: Peerless Tang Sect', 'Episódio 01'),
  ],
)

/** os players de um episódio (recorte de /douluo-dalu-episodio-262); os dois últimos são de outros sites */
const players = (file: string, types = [0, 1, 2, 3, 4, 5]) =>
  `<div class="slideContainer"> ${types.map((t, i) => `<div class="slideItem" data-play-num="${i}" data-video-url="${SITE}/player?file=${file}&type=${t}">Player ${i + 1}</div>`).join(' ')} </div>`

const native = (video: string, more = '') =>
  `<body>\n <iframe src="https://player.donghuanosekai.com/player-nativov2.php?v=${video}${more}" width="100%" height="100%" frameborder="0" allowfullscreen="allowfullscreen"></iframe> </body>\n</html>`
const blue = (video: string) =>
  `<body>\n <div class="wrapper-blue" onclick="dnskPlayerAd();">\n <iframe \n id="new-player-blue"\n src="${SITE}/player-new/?url=${encodeURIComponent(video)}&pic=https%3A%2F%2Fcdn.dnskcdn.link%2Fcapa_player-dnsk.webp" \n width="100%" \n scrolling="no">\n </iframe>\n </div> </body>`
const EMPTY = 'haha parece que não tem nada!'
const THIRD = '<body>\n <iframe id="player" width="100%" height="100%" src="https://sbrapid.com/e/oywhnbzkow66.html" frameborder="0"></iframe>\n </body>'

const V262 = `${CDN}/douluo-dalu/season1/262_1080p_e58abba9.mp4/index.m3u8`
const V001 = `${CDN}/douluo-dalu/season1/001_1080p_54356cb7.mp4/index.m3u8`

/** Um site de mentira: responde pelo começo do endereço (o mais comprido que casar) e guarda o que foi pedido. */
function site(pages: Record<string, string>) {
  const asked: { url: string; referer?: string }[] = []
  const getText = vi.fn(async (url: string, opts?: { referer?: string }) => {
    asked.push({ url, ...(opts?.referer ? { referer: opts.referer } : {}) })
    // o player de verdade só responde a quem diz que veio de uma página do site
    if (url.startsWith(`${SITE}/player?`) && !opts?.referer?.startsWith(`${SITE}/`)) return EMPTY
    const key = Object.keys(pages)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0]
    if (key === undefined) throw new Error(`não esperado: ${url}`)
    return pages[key]
  })
  const getJson = vi.fn(async (url: string) => JSON.parse(await getText(url)) as unknown)
  const urls = () => asked.map((a) => a.url)
  return { getText, getJson, asked, urls }
}

const kitsu = (list: KitsuAnime[]) => async (id: string) => {
  const hit = list.find((a) => a.id === id)
  if (!hit) throw new Error(`Kitsu sem ${id}`)
  return hit
}

const search = (name: string, nonce = '4c4380bfaa') => `${SEARCH}?keyword=${encodeURIComponent(name)}&type=undefined&nonce=${nonce}`

const BASE = {
  [KEY_URL]: KEY_PAGE,
  [SEARCH]: SEARCH_SOUL_LAND,
  [`${SITE}/douluo-dalu`]: DOULUO,
  [`${SITE}/douluo-dalu-jiandao-chen-xin`]: FILM,
  [`${SITE}/douluo-dalu-2-peerless-tang-sect`]: DOULUO2,
  [`${SITE}/douluo-dalu-episodio-262`]: players('MjcxNzE='),
  [`${SITE}/player?file=MjcxNzE=&type=0`]: native(V262),
}

const DOULUO_DALU: KitsuAnime = { id: '13677', titles: ['Douluo Dalu', 'Soul Land'], episodes: 26, tv: true, prequel: null }

it('se apresenta como Donghua no Sekai na lista de fontes', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.donghuanosekai', name: 'Donghua no Sekai', base: 'vistream://donghuanosekai' })
  expect(fonte.about).toBe('Animações chinesas legendadas, até 1080p.')
})

it('episódio: pega a chave da busca, acha o donghua pelo nome e entrega o vídeo do primeiro player', async () => {
  const s = site(BASE)
  const streams = await fonte.streams('series/kitsu:13677:262', { ...s, anime: kitsu([DOULUO_DALU]) })
  expect(streams).toEqual([{ addon: 'Donghua no Sekai', title: 'Douluo Dalu - Episódio 262', details: ['Legendado · 1080p'], url: V262, resolution: 1080 }])
  expect(s.urls()).toEqual([
    KEY_URL,
    search('Douluo Dalu'),
    `${SITE}/douluo-dalu`,
    `${SITE}/douluo-dalu-episodio-262`,
    `${SITE}/player?file=MjcxNzE=&type=0`,
  ])
  // só o player exige dizer de que página veio (a do episódio); e a lista do vídeo não é baixada
  expect(s.asked.map((a) => a.referer)).toEqual([undefined, undefined, undefined, undefined, `${SITE}/douluo-dalu-episodio-262`])
  expect(s.urls().some((u) => u.startsWith(CDN))).toBe(false)
})

it('a chave da busca é pedida uma vez só e serve para os pedidos seguintes', async () => {
  const s = site(BASE)
  const deps = { ...s, anime: kitsu([DOULUO_DALU]) }
  await fonte.streams('series/kitsu:13677:262', deps)
  await fonte.streams('series/kitsu:13677:262', deps)
  expect(s.urls().filter((u) => u === KEY_URL)).toHaveLength(1)
})

it('chave vencida: pega outra e repete a busca uma vez', async () => {
  const fresh = KEY_PAGE.replace('4c4380bfaa', 'aaaa1111bb')
  let home = 0
  const s = site({ ...BASE, [search('Douluo Dalu')]: EXPIRED })
  const getText = vi.fn(async (url: string, opts?: { referer?: string }) => (url === KEY_URL ? (home++ ? fresh : KEY_PAGE) : s.getText(url, opts)))
  const streams = await fonte.streams('series/kitsu:13677:262', { getText, getJson: s.getJson, anime: kitsu([DOULUO_DALU]) })
  expect(streams.map((v) => v.url)).toEqual([V262])
  expect(home).toBe(2)
  expect(s.urls()).toContain(search('Douluo Dalu', 'aaaa1111bb'))
})

it('nome que o site só tem em "Titulo Alternativo": abre as páginas dos resultados para ler os outros nomes', async () => {
  const s = site(BASE)
  const anime = kitsu([{ id: '13677', titles: ['Soul Land'], episodes: 26, tv: true, prequel: null }])
  const streams = await fonte.streams('series/kitsu:13677:262', { ...s, anime })
  expect(streams).toEqual([{ addon: 'Donghua no Sekai', title: 'Soul Land - Episódio 262', details: ['Legendado · 1080p'], url: V262, resolution: 1080 }])
  // a série com atores não é anime: nem é aberta; e a página do donghua é pedida uma vez só
  expect(s.urls().some((u) => u.includes('douluo-continent'))).toBe(false)
  expect(s.urls().filter((u) => u === `${SITE}/douluo-dalu`)).toHaveLength(1)
})

it('outro nome que não é o pedido não serve: "Soul Land 2" não cai em "Soul Land"', async () => {
  const s = site(BASE)
  const anime = kitsu([{ id: '1', titles: ['Soul Land 3'], episodes: 26, tv: true, prequel: null }])
  expect(await fonte.streams('series/kitsu:1:1', { ...s, anime })).toEqual([])
  expect(s.urls().some((u) => u.includes('/player?'))).toBe(false)
})

it('"II" e "2" no meio do nome são o mesmo: acha a continuação pelo outro nome dela', async () => {
  const s = site({
    ...BASE,
    [`${SITE}/douluo-dalu-2-peerless-tang-sect-episodio-01`]: players('GGG=', [0]),
    [`${SITE}/player?file=GGG=&type=0`]: native(`${CDN}/douluo-dalu-2/season1/001_1080p_77777777.mp4/index.m3u8`),
  })
  const anime = kitsu([{ id: '47604', titles: ['Douluo Dalu 2: Jueshi Tangmen'], episodes: 202, tv: false, prequel: null }])
  const streams = await fonte.streams('series/kitsu:47604:1', { ...s, anime })
  expect(streams.map((v) => [v.title, v.url])).toEqual([['Douluo Dalu 2: Jueshi Tangmen - Episódio 1', `${CDN}/douluo-dalu-2/season1/001_1080p_77777777.mp4/index.m3u8`]])
})

it('outro nome sem temporada na página de uma temporada vale para aquela temporada, não para a primeira', async () => {
  const other = 'Grandmaster of Demonic Cultivation, 魔道祖师'
  const s = site({
    [KEY_URL]: KEY_PAGE,
    [SEARCH]: SEARCH_MO_DAO,
    [`${SITE}/dinghai-fusheng-lu`]: seriesPage('Dinghai Fusheng Lu', 'Epic of Divinity Light', 'ONA', []),
    [`${SITE}/mo-dao-zu-shi-3a-temporada`]: seriesPage('Mo Dao Zu Shi - 3ª Temporada', other, 'ONA', [item('mo-dao-zu-shi-3-episodio-01', 'x', 'Episódio 01')]),
    [`${SITE}/mo-dao-zu-shi-2a-temporada`]: seriesPage('Mo Dao Zu Shi - 2ª Temporada', other, 'ONA', [item('mo-dao-zu-shi-2-episodio-01', 'x', 'Episódio 01')]),
    [`${SITE}/mo-dao-zu-shi-1a-temporada`]: seriesPage('Mo Dao Zu Shi - 1ª Temporada', other, 'ONA', [item('mo-dao-zu-shi-episodio-01', 'x', 'Episódio 01')]),
    [`${SITE}/mo-dao-zu-shi-episodio-01`]: players('HHH=', [0]),
    [`${SITE}/player?file=HHH=&type=0`]: native(`${CDN}/mo-dao-zu-shi/season1/001_1080p_88888888.mp4/index.m3u8`),
  })
  const anime = kitsu([{ id: '41036', titles: ['Grandmaster of Demonic Cultivation'], episodes: 15, tv: false, prequel: null }])
  const streams = await fonte.streams('series/kitsu:41036:1', { ...s, anime })
  expect(streams.map((v) => v.url)).toEqual([`${CDN}/mo-dao-zu-shi/season1/001_1080p_88888888.mp4/index.m3u8`])
  expect(s.urls().some((u) => u.includes('mo-dao-zu-shi-2-episodio') || u.includes('mo-dao-zu-shi-3-episodio'))).toBe(false)
})

it('duas páginas diferentes com o nome pedido só nos outros nomes: não dá para saber qual é, nada', async () => {
  const both = '{"900":{"title":"Heaven Official\u2019s Blessing Especial","url":"https:\\/\\/donghuanosekai.com\\/tgcf-especial"},"800":{"title":"Heaven Official\u2019s Blessing","url":"https:\\/\\/donghuanosekai.com\\/heaven-officials-blessing"}}'
  const pages = {
    [KEY_URL]: KEY_PAGE,
    [SEARCH]: both,
    [`${SITE}/tgcf-especial`]: seriesPage('Heaven Official’s Blessing Especial', '天官賜福, Tian Guan Ci Fu', 'ONA', [item('tgcf-especial-episodio-01', 'x', 'Episódio 01')]),
    [`${SITE}/heaven-officials-blessing`]: seriesPage('Heaven Official’s Blessing', '天官賜福, Tian Guan Ci Fu, TGCF', 'ONA', [item('heaven-officials-blessing-episodio-01', 'x', 'Episódio 01')]),
    [`${SITE}/heaven-officials-blessing-episodio-01`]: players('III=', [0]),
    [`${SITE}/player?file=III=&type=0`]: native(`${CDN}/heaven-officials-blessing/season1/01_720p_99999999.mp4/index.m3u8`),
  }
  const s = site(pages)
  const pinyin = kitsu([{ id: '42865', titles: ['Tian Guan Ci Fu'], episodes: 11, tv: false, prequel: null }])
  expect(await fonte.streams('series/kitsu:42865:1', { ...s, anime: pinyin })).toEqual([])
  expect(s.urls().some((u) => u.includes('episodio-01'))).toBe(false)
  // com o nome principal de uma delas entre os do Kitsu, é ela: a que só cita o nome fica de fora
  const named = kitsu([{ id: '42865', titles: ['Tian Guan Ci Fu', "Heaven Official's Blessing"], episodes: 11, tv: false, prequel: null }])
  const streams = await fonte.streams('series/kitsu:42865:1', { ...site(pages), anime: named })
  expect(streams.map((v) => v.url)).toEqual([`${CDN}/heaven-officials-blessing/season1/01_720p_99999999.mp4/index.m3u8`])
})

it('episódio em duas partes: entrega as duas, a primeira antes, e não troca os episódios seguintes', async () => {
  const s = site({
    ...BASE,
    [`${SITE}/douluo-dalu-episodio-240-parte-1`]: players('AAA='),
    [`${SITE}/douluo-dalu-episodio-240-parte-2`]: players('BBB='),
    [`${SITE}/player?file=AAA=&type=0`]: native(`${CDN}/douluo-dalu/season1/240a_1080p_11111111.mp4/index.m3u8`),
    [`${SITE}/player?file=BBB=&type=0`]: native(`${CDN}/douluo-dalu/season1/240b_1080p_22222222.mp4/index.m3u8`),
  })
  const streams = await fonte.streams('series/kitsu:13677:240', { ...s, anime: kitsu([DOULUO_DALU]) })
  expect(streams).toEqual([
    { addon: 'Donghua no Sekai', title: 'Douluo Dalu - Episódio 240', details: ['Legendado · 1080p', 'Parte 1'], url: `${CDN}/douluo-dalu/season1/240a_1080p_11111111.mp4/index.m3u8`, resolution: 1080 },
    { addon: 'Donghua no Sekai', title: 'Douluo Dalu - Episódio 240', details: ['Legendado · 1080p', 'Parte 2'], url: `${CDN}/douluo-dalu/season1/240b_1080p_22222222.mp4/index.m3u8`, resolution: 1080 },
  ])
  const after = await fonte.streams('series/kitsu:13677:262', { ...site(BASE), anime: kitsu([DOULUO_DALU]) })
  expect(after.map((v) => v.url)).toEqual([V262])
})

it('player vazio: tenta o seguinte; o endereço vai até o primeiro "&" e os players de outros sites não são abertos', async () => {
  const s = site({
    ...BASE,
    [`${SITE}/douluo-dalu-episodio-01`]: players('MTk2NTM='),
    [`${SITE}/player?file=MTk2NTM=&type=0`]: EMPTY,
    [`${SITE}/player?file=MTk2NTM=&type=1`]: native(V001, '&I=0:01&F=0:28'),
  })
  const streams = await fonte.streams('series/kitsu:13677:1', { ...s, anime: kitsu([DOULUO_DALU]) })
  expect(streams.map((v) => v.url)).toEqual([V001])
  expect(s.urls().filter((u) => u.includes('/player?'))).toEqual([`${SITE}/player?file=MTk2NTM=&type=0`, `${SITE}/player?file=MTk2NTM=&type=1`])
})

it('player novo: o endereço vem codificado em "url"; sem nenhum player do site com vídeo, nada', async () => {
  const pages = {
    ...BASE,
    [`${SITE}/douluo-dalu-episodio-02`]: players('CCC='),
    [`${SITE}/player?file=CCC=`]: EMPTY,
    [`${SITE}/player?file=CCC=&type=4`]: THIRD,
  }
  const s = site({ ...pages, [`${SITE}/player?file=CCC=&type=3`]: blue(`${CDN}/douluo-dalu/season1/002_720p_33333333.mp4/index.m3u8`) })
  const streams = await fonte.streams('series/kitsu:13677:2', { ...s, anime: kitsu([DOULUO_DALU]) })
  expect(streams).toEqual([
    { addon: 'Donghua no Sekai', title: 'Douluo Dalu - Episódio 2', details: ['Legendado · 720p'], url: `${CDN}/douluo-dalu/season1/002_720p_33333333.mp4/index.m3u8`, resolution: 720 },
  ])
  const none = site(pages)
  expect(await fonte.streams('series/kitsu:13677:2', { ...none, anime: kitsu([DOULUO_DALU]) })).toEqual([])
  expect(none.urls().some((u) => /type=[45]/.test(u))).toBe(false)
})

it('temporada com página própria ("- 2ª Temporada"): é a da temporada pedida', async () => {
  const s = site({
    [KEY_URL]: KEY_PAGE,
    [SEARCH]: SEARCH_MO_DAO,
    [`${SITE}/mo-dao-zu-shi-2a-temporada`]: seriesPage('Mo Dao Zu Shi - 2ª Temporada', 'Grandmaster of Demonic Cultivation 2, 魔道祖师 羡云篇', 'ONA', [
      item('mo-dao-zu-shi-2a-temporada-episodio-03', 'Mo Dao Zu Shi - 2ª Temporada', 'Episódio 03'),
      item('mo-dao-zu-shi-2a-temporada-episodio-02', 'Mo Dao Zu Shi - 2ª Temporada', 'Episódio 02'),
    ]),
    [`${SITE}/mo-dao-zu-shi-2a-temporada-episodio-03`]: players('DDD=', [0, 3]),
    [`${SITE}/player?file=DDD=&type=0`]: native(`${CDN}/mo-dao-zu-shi/season2/003_1080p_44444444.mp4/index.m3u8`),
  })
  const anime = kitsu([
    { id: '42203', titles: ['Mo Dao Zu Shi 2nd Season', 'The Founder of Diabolism 2'], episodes: 8, tv: true, prequel: '41075' },
    { id: '41075', titles: ['Mo Dao Zu Shi'], episodes: 15, tv: true, prequel: null },
  ])
  const streams = await fonte.streams('series/kitsu:42203:3', { ...s, anime })
  expect(streams).toEqual([
    { addon: 'Donghua no Sekai', title: 'Mo Dao Zu Shi 2nd Season - Episódio 3', details: ['Legendado · 1080p'], url: `${CDN}/mo-dao-zu-shi/season2/003_1080p_44444444.mp4/index.m3u8`, resolution: 1080 },
  ])
  expect(s.urls()).toContain(search('Mo Dao Zu Shi'))
  expect(s.urls().some((u) => u.includes('1a-temporada') || u.includes('3a-temporada'))).toBe(false)
})

it('temporada que o site junta na primeira página: conta corrida, com o aviso de onde está no site', async () => {
  const s = site({
    ...BASE,
    [`${SITE}/douluo-dalu-episodio-27`]: players('EEE=', [0]),
    [`${SITE}/player?file=EEE=&type=0`]: native(`${CDN}/douluo-dalu/season1/027_1080p_55555555.mp4/index.m3u8`),
  })
  const anime = kitsu([{ id: '42000', titles: ['Douluo Dalu 2nd Season'], episodes: 52, tv: true, prequel: '13677' }, DOULUO_DALU])
  const streams = await fonte.streams('series/kitsu:42000:1', { ...s, anime })
  expect(streams).toEqual([
    {
      addon: 'Donghua no Sekai',
      title: 'Douluo Dalu 2nd Season - Episódio 1',
      details: ['Legendado · 1080p', 'No site: Douluo Dalu, episódio 27'],
      url: `${CDN}/douluo-dalu/season1/027_1080p_55555555.mp4/index.m3u8`,
      resolution: 1080,
    },
  ])
})

it('filme: o item "Episódio Filme" da página do filme, achado por um dos outros nomes', async () => {
  const s = site({
    ...BASE,
    [`${SITE}/douluo-dalu-jiandao-chen-xin-o-filme`]: players('FFF=', [3]),
    [`${SITE}/player?file=FFF=&type=3`]: blue(`${CDN}/douluo-dalu-filme/season1/001_1080p_66666666.mp4/index.m3u8`),
  })
  const anime = kitsu([{ id: '50000', titles: ['Soul Land: Sword Master'], episodes: 1, tv: false, prequel: null }])
  const streams = await fonte.streams('movie/kitsu:50000', { ...s, anime })
  expect(streams).toEqual([
    { addon: 'Donghua no Sekai', title: 'Soul Land: Sword Master', details: ['Legendado · 1080p'], url: `${CDN}/douluo-dalu-filme/season1/001_1080p_66666666.mp4/index.m3u8`, resolution: 1080 },
  ])
})

it('série não cai no item de filme, e filme não cai num episódio de série', async () => {
  const film = kitsu([{ id: '1', titles: ['Douluo Dalu: Jiandao Chen Xin'], episodes: 12, tv: true, prequel: null }])
  expect(await fonte.streams('series/kitsu:1:1', { ...site(BASE), anime: film })).toEqual([])
  expect(await fonte.streams('movie/kitsu:13677', { ...site(BASE), anime: kitsu([DOULUO_DALU]) })).toEqual([])
})

it('episódio que o site não tem: nada, e os de outros donghuas no pé da página não contam', async () => {
  const s = site({ ...BASE, [`${SITE}/douluo-dalu`]: seriesPage('Douluo Dalu', '', 'ONA', [item('douluo-dalu-episodio-01', 'Douluo Dalu', 'Episódio 01')]) })
  expect(await fonte.streams('series/kitsu:13677:262', { ...s, anime: kitsu([DOULUO_DALU]) })).toEqual([])
  expect(s.urls().some((u) => u.includes('outro-donghua'))).toBe(false)
})

it('sem donghua de nome igual no site, nada (e sem abrir páginas de episódio)', async () => {
  const s = site({ [KEY_URL]: KEY_PAGE, [SEARCH]: NOTHING })
  const anime = kitsu([{ id: '1', titles: ['Um Anime Qualquer'], episodes: 12, tv: true, prequel: null }])
  expect(await fonte.streams('series/kitsu:1:3', { ...s, anime })).toEqual([])
  expect(s.urls().every((u) => u === KEY_URL || u.startsWith(SEARCH))).toBe(true)
})

it('pedido que não é de anime do Kitsu não vai ao site', async () => {
  const s = site({})
  expect(await fonte.streams('series/tt0903747:1:1', { ...s, anime: kitsu([]) })).toEqual([])
  expect(s.getText).not.toHaveBeenCalled()
})

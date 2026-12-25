import { expect, it, vi } from 'vitest'
import type { KitsuAnime } from '../../api/kitsu'
import { fonte } from './animesfhd'

const SITE = 'https://animesfhd.net'
const API = `${SITE}/api`

// Os recortes abaixo são das respostas reais (25/12/2026), só com os campos que a fonte lê.

const SEARCH_FRIEREN = {
  series: [
    {
      id: 2751618645542326,
      title: 'Sousou no Frieren',
      alt_titles: 'Frieren e a Jornada para o Além\nFrieren: Beyond Journey’s End\nSousou no Frieren',
      category: 'legendado',
      audios: ['dublado', 'legendado'],
      episode_count: 38,
      first_episode_id: 6151,
    },
    {
      id: 3583400196677902,
      title: 'Sousou no Frieren: ●● no Mahou',
      alt_titles: 'Sousou no Frieren Mini Anime\nFrieren: Beyond Journey’s End Mini Anime\n葬送のフリーレン ～●●の魔法～',
      category: 'legendado',
      audios: ['legendado'],
      episode_count: 12,
      first_episode_id: 4449519575583902,
    },
  ],
  page: 1,
  per_page: 24,
  has_more: false,
}

const SEARCH_JJK = {
  series: [
    { id: 2585501677018439, title: 'Jujutsu Kaisen', alt_titles: 'Jujutsu Kaisen', category: 'legendado', audios: ['dublado', 'legendado'], episode_count: 59, first_episode_id: 4062 },
    { id: 3448333345922070, title: 'Jujutsu Kaisen Modulo PV', alt_titles: '呪術廻戦≡ PV', category: 'legendado', audios: ['legendado'], episode_count: 1, first_episode_id: 4449519575564759 },
    {
      id: 1068898655697038,
      title: 'Jujutsu Kaisen 0',
      alt_titles: 'Jujutsu Kaisen 0: O Filme\nJujutsu Kaisen 0',
      category: 'filme',
      audios: ['dublado', 'legendado'],
      episode_count: 1,
      first_episode_id: 25131,
    },
  ],
  page: 1,
  per_page: 24,
  has_more: true,
}

const SEARCH_KIMI = {
  series: [
    { id: 1840322316168022, title: 'Kimi no Na wa.', alt_titles: 'Your Name.\nKimi no Na wa.', category: 'filme', audios: ['dublado', 'legendado'], episode_count: 1, first_episode_id: 22733 },
    // um comercial que cita o filme nos outros nomes e não tem vídeo
    {
      id: 1708212714678850,
      title: 'Suntory Minami Alps no Tennen Mizu',
      alt_titles: 'Kimi no Na wa.\nYour Name.\nSUNTORY × Kimi no Na wa.\nサントリー 南アルプスの天然水',
      category: 'legendado',
      audios: [],
      episode_count: 0,
      first_episode_id: null,
    },
  ],
  page: 1,
  per_page: 24,
  has_more: true,
}

interface V {
  series_id: number
  title: string
  season: number
  part: number
  season_label: string
  audio: string
  episode_count: number
  first_episode_id: number
  episode_id: number | null
}

const v = (series_id: number, title: string, season: number, audio: string, episode_count: number, first_episode_id: number, episode_id: number | null = null): V => ({
  series_id,
  title,
  season,
  part: 0,
  season_label: `Temporada ${season}`,
  audio,
  episode_count,
  first_episode_id,
  episode_id,
})

const FRIEREN_VERSIONS = [v(4025696312023039, 'Sousou no Frieren', 1, 'dublado', 38, 947593700418477), v(2751618645542326, 'Sousou no Frieren', 1, 'legendado', 38, 6151)]
const JJK_VERSIONS = [v(3961352052917525, 'Jujutsu Kaisen', 1, 'dublado', 59, 235155647748389), v(2585501677018439, 'Jujutsu Kaisen', 1, 'legendado', 59, 4062)]

const eps = (firstId: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: firstId + i, episode_number: from + i, title: `Episódio ${from + i}` }))

const seriesPage = (series: { id: number; title: string; category: string }, versions: V[], episodes: unknown[], format = 'tv') => ({
  series,
  seo: { name: series.title, heading: series.title, season: 1, seasons: 1, audio: series.category === 'dublado' ? 'dublado' : 'legendado', format },
  versions,
  collection: [],
  episodes,
  page: 1,
  per_page: 200,
  has_more: false,
  pages: 1,
  episode_count: episodes.length,
})

const source = (id: number, kind: 's3' | 's5' | 's6', audio: string, more: Record<string, unknown> = {}) => ({
  id,
  label: 'Player 1',
  kind: 'file',
  url: kind === 's5' ? `/api/v/s5?source=${id}` : `/api/v/${kind}?source=${id}&playlist=.m3u8`,
  audio,
  health: 'unknown',
  media_kind: kind,
  downloadable: true,
  native_video: true,
  castable: true,
  ...more,
})

/** a resposta de /api/episodes/<id>: o episódio, os vídeos e o mesmo episódio nos outros áudios */
const episodePage = (id: number, series_id: number, category: string, number: number, mal: { id: number; episode: number } | null, versions: V[], sources: unknown[]) => ({
  versions,
  episode: { id, series_id, series_title: 'x', series_category: category, episode_number: number, title: 'x', ...(mal ? { mal } : {}), subtitle_url: '' },
  sources,
  source_resolution: 'catalog',
})

/** Um site de mentira: responde pelo começo do endereço (o mais comprido que casar) e guarda o que foi pedido. */
function site(pages: Record<string, unknown>) {
  const asked: string[] = []
  const answer = (url: string) => {
    asked.push(url)
    const key = Object.keys(pages)
      .filter((k) => url.startsWith(`${API}${k}`))
      .sort((a, b) => b.length - a.length)[0]
    if (key === undefined) throw new Error(`não esperado: ${url}`)
    return pages[key]
  }
  const getJson = vi.fn(async (url: string) => answer(url))
  const getText = vi.fn(async (url: string) => JSON.stringify(answer(url)))
  return { getJson, getText, asked }
}

const kitsu = (list: KitsuAnime[]) => async (id: string) => {
  const hit = list.find((a) => a.id === id)
  if (!hit) throw new Error(`Kitsu sem ${id}`)
  return hit
}

const FRIEREN: KitsuAnime = { id: '46474', titles: ['Sousou no Frieren', 'Frieren: Beyond Journey’s End'], episodes: 28, tv: true, prequel: null }
const JJK2: KitsuAnime = { id: '45857', titles: ['Jujutsu Kaisen Season 2', 'Jujutsu Kaisen 2nd Season'], episodes: 23, tv: true, prequel: '42765' }
const JJK1: KitsuAnime = { id: '42765', titles: ['Jujutsu Kaisen'], episodes: 24, tv: true, prequel: '44212' }
const JJK0: KitsuAnime = { id: '44212', titles: ['Jujutsu Kaisen 0'], episodes: 1, tv: false, prequel: null }
const ONE_PIECE: KitsuAnime = { id: '12', titles: ['One Piece'], episodes: null, tv: true, prequel: null }

it('se apresenta como AnimesFHD na lista de fontes', () => {
  expect(fonte.addon).toMatchObject({ id: 'vistream.animesfhd', name: 'AnimesFHD', base: 'vistream://animesfhd' })
  expect(fonte.about).toBe('Animes dublados e legendados, até 1080p.')
})

it('entrega o legendado e o dublado do episódio, com os endereços do próprio site e sem identificação', async () => {
  const dubVersions = [v(4025696312023039, 'Sousou no Frieren', 1, 'dublado', 38, 947593700418477, 947593700418478), v(2751618645542326, 'Sousou no Frieren', 1, 'legendado', 38, 6151, 6152)]
  const s = site({
    '/series?': SEARCH_FRIEREN,
    '/series/2751618645542326': seriesPage({ id: 2751618645542326, title: 'Sousou no Frieren', category: 'legendado' }, FRIEREN_VERSIONS, eps(6151, 1, 38)),
    '/episodes/6152': episodePage(6152, 2751618645542326, 'legendado', 2, { id: 52991, episode: 2 }, dubVersions, [source(4198979379494200, 's6', 'legendado')]),
    '/episodes/947593700418478': episodePage(947593700418478, 4025696312023039, 'dublado', 2, { id: 52991, episode: 2 }, dubVersions, [source(4503591148989100, 's5', 'dublado')]),
  })
  const streams = await fonte.streams('series/kitsu:46474:2', { ...s, anime: kitsu([FRIEREN]) })
  expect(streams).toEqual([
    { addon: 'AnimesFHD', title: 'Sousou no Frieren - Episódio 2', details: ['Legendado'], url: `${API}/v/s6?source=4198979379494200&playlist=.m3u8`, hls: true },
    { addon: 'AnimesFHD', title: 'Sousou no Frieren - Episódio 2', details: ['Dublado'], url: `${API}/v/s5?source=4503591148989100` },
  ])
  expect(s.asked).toEqual([
    `${API}/series?pagination=1&page=1&per_page=24&q=Sousou%20no%20Frieren`,
    `${API}/series/2751618645542326?page=1&per_page=200`,
    `${API}/episodes/6152`,
    `${API}/episodes/947593700418478`,
  ])
  // o endereço do vídeo é só entregue ao player: pedir aqui baixaria o vídeo
  expect(s.asked.some((u) => u.includes('/api/v/'))).toBe(false)
})

it('temporada seguinte: o site junta tudo na primeira e conta corrido', async () => {
  // recorte de /api/episodes/4087 (Jujutsu Kaisen, episódio 26 = o 2 da 2ª temporada)
  const versions = [v(3961352052917525, 'Jujutsu Kaisen', 1, 'dublado', 59, 235155647748389, 372179369096170), v(2585501677018439, 'Jujutsu Kaisen', 1, 'legendado', 59, 4062, 4087)]
  const s = site({
    '/series?': SEARCH_JJK,
    '/series/2585501677018439': seriesPage({ id: 2585501677018439, title: 'Jujutsu Kaisen', category: 'legendado' }, JJK_VERSIONS, eps(4062, 1, 59)),
    '/episodes/4087': episodePage(4087, 2585501677018439, 'legendado', 26, { id: 51009, episode: 2 }, versions, [source(4497266142240656, 's6', 'legendado')]),
    '/episodes/372179369096170': episodePage(372179369096170, 3961352052917525, 'dublado', 26, { id: 51009, episode: 2 }, versions, [source(4503591148989143, 's5', 'dublado')]),
  })
  const streams = await fonte.streams('series/kitsu:45857:2', { ...s, anime: kitsu([JJK2, JJK1, JJK0]) })
  const note = 'No site: Jujutsu Kaisen, episódio 26'
  expect(streams).toEqual([
    { addon: 'AnimesFHD', title: 'Jujutsu Kaisen Season 2 - Episódio 2', details: ['Legendado', note], url: `${API}/v/s6?source=4497266142240656&playlist=.m3u8`, hls: true },
    { addon: 'AnimesFHD', title: 'Jujutsu Kaisen Season 2 - Episódio 2', details: ['Dublado', note], url: `${API}/v/s5?source=4503591148989143` },
  ])
})

it('o dublado que o site aponta é outro episódio: fica só o legendado', async () => {
  const versions = [v(3961352052917525, 'Jujutsu Kaisen', 1, 'dublado', 59, 235155647748389, 372179369096170), v(2585501677018439, 'Jujutsu Kaisen', 1, 'legendado', 59, 4062, 4087)]
  const s = site({
    '/series?': SEARCH_JJK,
    '/series/2585501677018439': seriesPage({ id: 2585501677018439, title: 'Jujutsu Kaisen', category: 'legendado' }, JJK_VERSIONS, eps(4062, 1, 59)),
    '/episodes/4087': episodePage(4087, 2585501677018439, 'legendado', 26, { id: 51009, episode: 2 }, versions, [source(4497266142240656, 's6', 'legendado')]),
    '/episodes/372179369096170': episodePage(372179369096170, 3961352052917525, 'dublado', 27, { id: 51009, episode: 3 }, versions, [source(4503591148989143, 's5', 'dublado')]),
  })
  const streams = await fonte.streams('series/kitsu:45857:2', { ...s, anime: kitsu([JJK2, JJK1, JJK0]) })
  expect(streams.map((x) => x.details[0])).toEqual(['Legendado'])
})

it('o site diz que o episódio é outro do que o pedido: na dúvida, nada', async () => {
  const s = site({
    '/series?': SEARCH_JJK,
    '/series/2585501677018439': seriesPage({ id: 2585501677018439, title: 'Jujutsu Kaisen', category: 'legendado' }, JJK_VERSIONS, eps(4062, 1, 59)),
    // a conta corrida caiu no 26, mas o site diz que esse é o episódio 3 da temporada
    '/episodes/4087': episodePage(4087, 2585501677018439, 'legendado', 26, { id: 51009, episode: 3 }, JJK_VERSIONS, [source(4497266142240656, 's6', 'legendado')]),
  })
  expect(await fonte.streams('series/kitsu:45857:2', { ...s, anime: kitsu([JJK2, JJK1, JJK0]) })).toEqual([])
})

// One Piece no site: 23 séries ("Temporada 1" a "Temporada 23"), cada uma contada do 1; as legendadas somam 1180
const OP_COUNTS = [61, 16, 14, 39, 13, 52, 33, 35, 73, 45, 26, 14, 101, 58, 62, 50, 56, 55, 74, 14, 197, 67, 25]
const OP_SUB = [1102231096803347, 1129239432902106, 3730606979713404, 2128583160765574, 613898736165406, 4069957252843505, 4338029046247687, 2177716964898153, 3550359035018185, 647585481459959, 508357361798999, 728636852817513, 856988719916614, 766565175021148, 2926525455895010, 4481808364077007, 3386626616074260, 1046508740028245, 3776184452115103, 2375360747523829, 1873094788089751, 2841493930095433, 1490400448639364]
const OP_FIRST = [1129, 1251, 1283, 1311, 1389, 1415, 1519, 1585, 1655, 1801, 1891, 1943, 1971, 2125, 2183, 2245, 2295, 2351, 2406, 2480, 2494, 2691, 2758]
/** as dubladas vão só até a temporada 20; os números delas aqui são 9000 + temporada */
const opVersions = (pick: (season: number, audio: string) => number | null = () => null) =>
  OP_COUNTS.flatMap((count, i) => [
    ...(i < 20 ? [v(9000 + i + 1, 'One Piece', i + 1, 'dublado', count, 700000 + i, pick(i + 1, 'dublado'))] : []),
    v(OP_SUB[i], 'One Piece', i + 1, 'legendado', count, OP_FIRST[i], pick(i + 1, 'legendado')),
  ])
const SEARCH_OP = {
  series: [
    { id: 1102231096803347, title: 'One Piece', alt_titles: 'One Piece', category: 'legendado', audios: ['dublado', 'legendado'], episode_count: 61, first_episode_id: 1129 },
    { id: 584562564623564, title: 'One Piece Film: Red', alt_titles: 'One Piece Film Red\nONE PIECE FILM: RED', category: 'filme', audios: ['dublado', 'legendado'], episode_count: 1, first_episode_id: 117242 },
  ],
  page: 1,
  per_page: 24,
  has_more: true,
}
const OP_S1 = seriesPage({ id: 1102231096803347, title: 'One Piece', category: 'legendado' }, opVersions(), eps(1129, 1, 61))

it('One Piece: o número corrido vira temporada e episódio do site (1000 = temporada 21, episódio 109)', async () => {
  const s = site({
    '/series?': SEARCH_OP,
    '/series/1102231096803347': OP_S1,
    '/series/1873094788089751': seriesPage({ id: 1873094788089751, title: 'One Piece', category: 'legendado' }, opVersions(), eps(2494, 1, 197)),
    '/episodes/2602': episodePage(2602, 1873094788089751, 'legendado', 109, { id: 21, episode: 1000 }, opVersions((season, audio) => (season === 21 && audio === 'legendado' ? 2602 : null)), [
      // este episódio é do tipo s3 no site de verdade
      source(3534769450053632, 's3', 'legendado'),
    ]),
  })
  const streams = await fonte.streams('series/kitsu:12:1000', { ...s, anime: kitsu([ONE_PIECE]) })
  expect(streams).toEqual([
    {
      addon: 'AnimesFHD',
      title: 'One Piece - Episódio 1000',
      details: ['Legendado', 'No site: One Piece, Temporada 21, episódio 109'],
      // a lista do tipo s3 responde "use o reserva" (409): vai o endereço reserva, que redireciona para o arquivo
      url: `${API}/v/s3?source=3534769450053632&alt=1`,
    },
  ])
  expect(s.asked.slice(1)).toEqual([`${API}/series/1102231096803347?page=1&per_page=200`, `${API}/series/1873094788089751?page=1&per_page=200`, `${API}/episodes/2602`])
})

it('One Piece: último da temporada 1, primeiro da 2 (com o dublado da mesma temporada) e episódio que ainda não existe', async () => {
  const pages = {
    '/series?': SEARCH_OP,
    '/series/1102231096803347': OP_S1,
    '/series/1129239432902106': seriesPage({ id: 1129239432902106, title: 'One Piece', category: 'legendado' }, opVersions(), eps(1251, 1, 16)),
    '/episodes/1189': episodePage(1189, 1102231096803347, 'legendado', 61, { id: 21, episode: 61 }, opVersions(), [source(4100000000000061, 's6', 'legendado')]),
    // o mesmo episódio em cada áudio vem só na temporada dele
    '/episodes/1251': episodePage(1251, 1129239432902106, 'legendado', 1, { id: 21, episode: 62 }, opVersions((season, audio) => (season === 2 ? (audio === 'dublado' ? 3626521172268671 : 1251) : null)), [
      source(4100000000000062, 's6', 'legendado'),
    ]),
    '/episodes/3626521172268671': episodePage(3626521172268671, 9002, 'dublado', 1, { id: 21, episode: 62 }, opVersions(), [source(4100000000000162, 's5', 'dublado')]),
  }
  const last = await fonte.streams('series/kitsu:12:61', { ...site(pages), anime: kitsu([ONE_PIECE]) })
  // no site é o mesmo número do pedido: sem aviso
  expect(last.map((x) => [x.details, x.url])).toEqual([[['Legendado'], `${API}/v/s6?source=4100000000000061&playlist=.m3u8`]])

  const first = await fonte.streams('series/kitsu:12:62', { ...site(pages), anime: kitsu([ONE_PIECE]) })
  const note = 'No site: One Piece, Temporada 2, episódio 1'
  expect(first.map((x) => [x.details, x.url])).toEqual([
    [['Legendado', note], `${API}/v/s6?source=4100000000000062&playlist=.m3u8`],
    [['Dublado', note], `${API}/v/s5?source=4100000000000162`],
  ])

  const s = site(pages)
  expect(await fonte.streams('series/kitsu:12:1181', { ...s, anime: kitsu([ONE_PIECE]) })).toEqual([])
  expect(s.asked.some((u) => u.includes('/episodes/'))).toBe(false)
})

it('temporada com mais de 200 episódios: pede a página certa da lista', async () => {
  const long = [v(77, 'Longo', 1, 'legendado', 500, 1000)]
  const s = site({
    '/series?': { series: [{ id: 77, title: 'Longo', alt_titles: '', category: 'legendado', audios: ['legendado'], episode_count: 500, first_episode_id: 1000 }] },
    '/series/77?page=1': seriesPage({ id: 77, title: 'Longo', category: 'legendado' }, long, eps(1000, 1, 200)),
    '/series/77?page=2': seriesPage({ id: 77, title: 'Longo', category: 'legendado' }, long, eps(1200, 201, 400)),
    '/episodes/1249': episodePage(1249, 77, 'legendado', 250, null, long, [source(555, 's6', 'legendado')]),
  })
  const anime = kitsu([{ id: '5', titles: ['Longo'], episodes: 500, tv: true, prequel: null }])
  const streams = await fonte.streams('series/kitsu:5:250', { ...s, anime })
  expect(streams.map((x) => x.url)).toEqual([`${API}/v/s6?source=555&playlist=.m3u8`])
  expect(s.asked).toContain(`${API}/series/77?page=2&per_page=200`)
})

it('filme: a página de filme com o nome pedido; o comercial que só cita o filme fica de fora', async () => {
  const versions = (sub: number | null, dub: number | null) => [
    { ...v(2739386534041255, 'Kimi no Na wa.', 1, 'dublado', 1, 19600961655823, dub), season_label: 'Kimi no Na wa.' },
    { ...v(1840322316168022, 'Kimi no Na wa.', 1, 'legendado', 1, 22733, sub), season_label: 'Kimi no Na wa.' },
  ]
  const s = site({
    '/series?': SEARCH_KIMI,
    '/series/1840322316168022': seriesPage({ id: 1840322316168022, title: 'Kimi no Na wa.', category: 'filme' }, versions(null, null), [{ id: 22733, episode_number: 1, title: 'Episódio 1' }], 'movie'),
    '/episodes/22733': episodePage(22733, 1840322316168022, 'filme', 1, { id: 32281, episode: 1 }, versions(22733, 19600961655823), [source(4100000000000900, 's6', 'legendado')]),
    '/episodes/19600961655823': episodePage(19600961655823, 2739386534041255, 'filme', 1, { id: 32281, episode: 1 }, versions(22733, 19600961655823), [source(4100000000000901, 's5', 'dublado')]),
  })
  const anime = kitsu([{ id: '11614', titles: ['Kimi no Na wa.', 'Your Name.'], episodes: 1, tv: false, prequel: null }])
  const streams = await fonte.streams('movie/kitsu:11614', { ...s, anime })
  expect(streams).toEqual([
    { addon: 'AnimesFHD', title: 'Kimi no Na wa.', details: ['Legendado'], url: `${API}/v/s6?source=4100000000000900&playlist=.m3u8`, hls: true },
    { addon: 'AnimesFHD', title: 'Kimi no Na wa.', details: ['Dublado'], url: `${API}/v/s5?source=4100000000000901` },
  ])
  expect(s.asked.some((u) => u.includes('1708212714678850'))).toBe(false)
})

it('série não cai em filme de mesmo nome, nem filme em série', async () => {
  const film = { series: [{ id: 1, title: 'Igual', alt_titles: '', category: 'filme', audios: ['legendado'], episode_count: 1, first_episode_id: 10 }] }
  const show = { series: [{ id: 2, title: 'Igual', alt_titles: '', category: 'legendado', audios: ['legendado'], episode_count: 12, first_episode_id: 20 }] }
  const tv = kitsu([{ id: '7', titles: ['Igual'], episodes: 12, tv: true, prequel: null }])
  const s = site({ '/series?': film })
  expect(await fonte.streams('series/kitsu:7:1', { ...s, anime: tv })).toEqual([])
  expect(await fonte.streams('movie/kitsu:7', { ...site({ '/series?': show }), anime: tv })).toEqual([])
  expect(s.asked.every((u) => u.startsWith(`${API}/series?`))).toBe(true)
})

it('só entram os vídeos que o site toca no próprio player, e de dentro do site', async () => {
  const s = site({
    '/series?': SEARCH_FRIEREN,
    '/series/2751618645542326': seriesPage({ id: 2751618645542326, title: 'Sousou no Frieren', category: 'legendado' }, [FRIEREN_VERSIONS[1]], eps(6151, 1, 38)),
    '/episodes/6152': episodePage(6152, 2751618645542326, 'legendado', 2, null, [FRIEREN_VERSIONS[1]], [
      source(1, 's6', 'legendado', { native_video: false }),
      source(2, 's6', 'legendado', { url: '' }),
      source(3, 's6', 'legendado', { url: 'https://outro.test/embed/abc', media_kind: 'embed' }),
      source(4, 's6', 'legendado', { url: '//outro.test/api/v/s6?source=4' }),
      // tipo de vídeo que a fonte não conhece: não dá para saber se toca
      source(6, 's6', 'legendado', { url: '/api/v/s9?source=6&playlist=.m3u8', media_kind: 's9' }),
      source(5, 's5', 'dublado'),
    ]),
  })
  const streams = await fonte.streams('series/kitsu:46474:2', { ...s, anime: kitsu([FRIEREN]) })
  // o áudio é o que o site diz de cada vídeo
  expect(streams.map((x) => [x.details[0], x.url])).toEqual([['Dublado', `${API}/v/s5?source=5`]])
})

it('episódio que o site não tem, ou sem vídeo: nada', async () => {
  const pages = {
    '/series?': SEARCH_FRIEREN,
    '/series/2751618645542326': seriesPage({ id: 2751618645542326, title: 'Sousou no Frieren', category: 'legendado' }, FRIEREN_VERSIONS, eps(6151, 1, 38)),
    '/episodes/6152': episodePage(6152, 2751618645542326, 'legendado', 2, null, FRIEREN_VERSIONS, []),
  }
  const beyond = site(pages)
  expect(await fonte.streams('series/kitsu:46474:39', { ...beyond, anime: kitsu([FRIEREN]) })).toEqual([])
  expect(beyond.asked.some((u) => u.includes('/episodes/'))).toBe(false)
  expect(await fonte.streams('series/kitsu:46474:2', { ...site(pages), anime: kitsu([FRIEREN]) })).toEqual([])
})

it('sem anime de nome igual no site, nada (e sem abrir páginas à toa)', async () => {
  const s = site({ '/series?': SEARCH_JJK })
  const anime = kitsu([{ id: '1', titles: ['Um Anime Qualquer'], episodes: 12, tv: true, prequel: null }])
  expect(await fonte.streams('series/kitsu:1:3', { ...s, anime })).toEqual([])
  expect(s.asked.every((u) => u.startsWith(`${API}/series?`))).toBe(true)
})

it('pedido que não é de anime do Kitsu não vai ao site', async () => {
  const s = site({})
  expect(await fonte.streams('series/tt0903747:1:1', { ...s, anime: kitsu([]) })).toEqual([])
  expect(s.getJson).not.toHaveBeenCalled()
})

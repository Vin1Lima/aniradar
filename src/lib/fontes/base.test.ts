import { expect, it, vi } from 'vitest'
import type { KitsuAnime } from '../../api/kitsu'
import { bloggerUrl, findOnSite, parseAsk, parseBlogger, pickNumbered, seasonless, titleKey, version } from './base'

it('lê o pedido de episódio e de filme; outro tipo de número não é com as fontes', () => {
  expect(parseAsk('series/kitsu:46474:2')).toEqual({ movie: false, kitsuId: '46474', number: 2 })
  expect(parseAsk('movie/kitsu:11614')).toEqual({ movie: true, kitsuId: '11614', number: 1 })
  expect(parseAsk('series/tt0903747:1:1')).toBeNull()
})

it('o mesmo anime e a mesma temporada, escritos de vários jeitos, dão a mesma chave', () => {
  const s2 = { base: 'jujutsukaisen', season: 2, dub: false }
  expect(titleKey('Jujutsu Kaisen 2nd Season')).toEqual(s2)
  expect(titleKey('Jujutsu Kaisen Season 2')).toEqual(s2)
  expect(titleKey('Jujutsu Kaisen 2')).toEqual(s2)
  expect(titleKey('Jujutsu Kaisen II')).toEqual(s2)
  expect(titleKey('Jujutsu Kaisen – 2ª Temporada')).toEqual(s2)
  expect(titleKey('Jujutsu Kaisen 2 Dublado – Todos os Episódios')).toEqual({ ...s2, dub: true })
  expect(titleKey('Jujutsu Kaisen')).toEqual({ base: 'jujutsukaisen', season: 1, dub: false })
})

it('número que é do nome não vira temporada', () => {
  expect(titleKey('Jujutsu Kaisen 0')).toEqual({ base: 'jujutsukaisen0', season: 1, dub: false })
  expect(titleKey('Mob Psycho 100')).toEqual({ base: 'mobpsycho100', season: 1, dub: false })
  expect(titleKey('Frieren: Beyond Journey’s End').base).toBe(titleKey("frieren beyond journey's end").base)
  // a parte de uma temporada fica no nome: os dois lados escrevem igual
  expect(titleKey('Attack on Titan Season 3 Part 2')).toEqual({ base: 'attackontitanpart2', season: 3, dub: false })
})

it('tira a temporada do nome para a busca do site', () => {
  expect(seasonless('Jujutsu Kaisen 2nd Season')).toBe('Jujutsu Kaisen')
  expect(seasonless('Sousou no Frieren 2')).toBe('Sousou no Frieren')
  expect(seasonless('Mo Dao Zu Shi - 2ª Temporada')).toBe('Mo Dao Zu Shi')
  expect(seasonless('Jujutsu Kaisen 0')).toBe('Jujutsu Kaisen 0')
})

const anime = (list: KitsuAnime[]) => async (id: string) => list.find((a) => a.id === id)!
const JJK2: KitsuAnime = { id: '2', titles: ['Jujutsu Kaisen 2nd Season'], episodes: 23, tv: true, prequel: '1' }
const JJK1: KitsuAnime = { id: '1', titles: ['Jujutsu Kaisen'], episodes: 24, tv: true, prequel: '0' }
const JJK0: KitsuAnime = { id: '0', titles: ['Jujutsu Kaisen 0'], episodes: 1, tv: false, prequel: null }
const site = (pages: string[]) => ({ search: vi.fn(async () => pages), names: (t: string) => [t] })

it('site com uma página por temporada: acha a da temporada pedida, a dublada e a legendada', async () => {
  const s = site(['Jujutsu Kaisen', 'Jujutsu Kaisen 2', 'Jujutsu Kaisen 2 Dublado', 'Jujutsu Kaisen 0: O Filme'])
  const found = await findOnSite(JJK2, false, { anime: anime([JJK2, JJK1, JJK0]) }, s)
  expect(found).toEqual({ items: [{ item: 'Jujutsu Kaisen 2', dub: false }, { item: 'Jujutsu Kaisen 2 Dublado', dub: true }], before: 0 })
  expect(s.search).toHaveBeenCalledWith('Jujutsu Kaisen')
})

it('site que junta as temporadas: cai na página da primeira e soma os episódios dela', async () => {
  const s = site(['Jujutsu Kaisen', 'Jujutsu Kaisen Dublado', 'Jujutsu Kaisen 0: O Filme'])
  const found = await findOnSite(JJK2, false, { anime: anime([JJK2, JJK1, JJK0]) }, s)
  expect(found).toEqual({ items: [{ item: 'Jujutsu Kaisen', dub: false }, { item: 'Jujutsu Kaisen Dublado', dub: true }], before: 24 })
})

it('sem página de nome igual, nada; e filme não volta pelas temporadas', async () => {
  expect(await findOnSite(JJK2, false, { anime: anime([JJK2, JJK1, JJK0]) }, site(['Outro Anime']))).toBeNull()
  expect(await findOnSite({ ...JJK0, prequel: '1' }, true, { anime: anime([JJK1]) }, site(['Jujutsu Kaisen']))).toBeNull()
})

it('nome alternativo do site também vale, e a marca de dublado é a do nome principal', async () => {
  const s = { search: async () => [['Douluo Dalu', 'Soul Land']], names: (t: string[]) => t }
  const found = await findOnSite({ id: '9', titles: ['Soul Land'], episodes: 260, tv: true, prequel: null }, false, { anime: anime([]) }, s)
  expect(found?.items).toEqual([{ item: ['Douluo Dalu', 'Soul Land'], dub: false }])
})

const eps = (...list: [number | null, number][]) => list.map(([season, number]) => ({ season, number }))

it('escolhe o episódio: contagem corrida, contagem que recomeça e filme', () => {
  const restarting = eps([1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [3, 1])
  // pedido da 1ª temporada: o número dela, não o de outra temporada
  expect(pickNumbered(restarting, 2, 0, false)).toEqual({ season: 1, number: 2 })
  // pedido de temporada seguinte (3 episódios antes): vale a posição na lista inteira
  expect(pickNumbered(restarting, 4, 3, false)).toEqual({ season: 2, number: 1 })
  expect(pickNumbered(restarting, 6, 5, false)).toEqual({ season: 3, number: 1 })
  expect(pickNumbered(restarting, 9, 5, false)).toBeNull()
  const running = eps([19, 835], [19, 836], [20, 900], [21, 1180])
  expect(pickNumbered(running, 900, 0, false)).toEqual({ season: 20, number: 900 })
  expect(pickNumbered(running, 5, 0, false)).toBeNull()
  expect(pickNumbered(eps([null, 1]), 1, 0, true)).toEqual({ season: null, number: 1 })
})

const page = (list: string) =>
  `<html><c-wiz jsrenderer="x" data-p="%.@.null,null,null,null,&quot;https://www.blogger.com/video.g?token\\u003dAAA&quot;,null,null,${list}]" jscontroller="y"></c-wiz></html>`

it('lê os vídeos de uma página do Blogger, o melhor primeiro; vídeo removido não dá nada', () => {
  const two = '[1,null,[[&quot;https://rr2.googlevideo.com/videoplayback?itag\\u003d18\\u0026a\\u003d1&quot;,[18]],[&quot;https://rr2.googlevideo.com/videoplayback?itag\\u003d22&quot;,[22]]]]'
  expect(parseBlogger(page(two))).toEqual([
    { url: 'https://rr2.googlevideo.com/videoplayback?itag=22', height: 720 },
    { url: 'https://rr2.googlevideo.com/videoplayback?itag=18&a=1', height: 360 },
  ])
  expect(parseBlogger(page('[2]'))).toEqual([])
  expect(parseBlogger('<html>outra coisa</html>')).toEqual([])
})

it('acha o endereço do vídeo do Blogger num iframe ou num JSON', () => {
  expect(bloggerUrl('<iframe src="https://www.blogger.com/video.g?token=AD6v5d-x_Y" allowfullscreen>')).toBe('https://www.blogger.com/video.g?token=AD6v5d-x_Y')
  expect(bloggerUrl('{"videoUrl":"https:\\/\\/www.blogger.com\\/video.g?token=AD6"}')).toBe('https://www.blogger.com/video.g?token=AD6')
  expect(bloggerUrl('<iframe src="https://outro.test/embed">')).toBeNull()
})

it('monta a linha da versão com áudio, qualidade e a identificação do player', () => {
  expect(version('Fonte X', { movie: false, number: 3, kitsuId: '1' }, 'Naruto', { url: 'https://v.test/a.mp4', dub: true, height: 720, ua: 'ViStream' })).toEqual({
    addon: 'Fonte X',
    title: 'Naruto - Episódio 3',
    details: ['Dublado · 720p'],
    url: 'https://v.test/a.mp4',
    resolution: 720,
    ua: 'ViStream',
  })
  expect(version('Fonte X', { movie: true, number: 1, kitsuId: '1' }, 'Your Name', { url: 'https://v.test/f.m3u8', dub: false }).title).toBe('Your Name')
})

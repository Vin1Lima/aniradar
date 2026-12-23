// @vitest-environment node
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { fetchManifest, fetchStreams } from '../src/lib/addons'
import { matches, targetsOf, type Names, type Wanted } from './names.ts'
import { parsePage, readDub, readText, toVideo, type Video } from './page.ts'
import { createMyAddon } from './server.ts'
import { createSite, fetchPage, pageAddress, type SiteOptions } from './site.ts'

const said = (text: string) => {
  const { name, season, episode, end } = readText(text)
  return [name, season, episode, ...(end ? [end] : [])]
}

describe('readText', () => {
  it.each([
    ['Naruto Dublado Episódio 5', ['naruto', null, 5]],
    ['Assistir Naruto Dublado Online em HD', ['naruto', null, null]],
    ['Attack on Titan 2ª Temporada Episódio 03 Dublado', ['attack on titan', 2, 3]],
    ['Shingeki no Kyojin - Segunda Temporada - Ep. 12', ['shingeki no kyojin', 2, 12]],
    ['Attack on Titan Season 3 Part 2 Episódio 1', ['attack on titan part 2', 3, 1]],
    ['Naruto.S02E07.DUBLADO.1080p.WEB-DL.mkv', ['naruto', 2, 7]],
    ['Round 6 T1E2 1080p', ['round 6', 1, 2]],
    ['Bleach 1x02', ['bleach', 1, 2]],
    ['[Grupo] One Piece - 1071 [1080p]', ['one piece', null, 1071]],
    ['Dragon Ball Z Episódios 01 a 39', ['dragon ball z', null, 1, 39]],
    ['Bleach 01-20 Dublado', ['bleach', null, 1, 20]],
    ['Episódio 7 Temporada 2', ['', 2, 7]],
    ['Episódio 1 - 1080p', ['', null, 1]],
    ['Opção 2 - 720p', ['', null, null]],
    ['05', ['', null, 5]],
    ['A Viagem de Chihiro (2001) Dublado', ['viagem de chihiro', null, null]],
    ['Mob Psycho 100 Dublado', ['mob psycho 100', null, null]],
    ['Naruto Dublado: 1x5', ['naruto', 1, 5]],
    ['Naruto: 1×05', ['naruto', 1, 5]],
    ['Naruto 2° Temporada Episódio 5', ['naruto', 2, 5]],
    ['Dublado 2', ['2', null, null]],
    ['Baixar 720p - 350 MB', ['', null, null]],
    ['Episódios: 220', ['', null, null]],
    ['05-12-2023', ['', null, null]],
    ['Breaking Bad 1ª a 5ª Temporada Dublado', ['breaking bad', null, null]],
    ['Your Name - O Filme Dublado', ['your name', null, null]],
    ['Assistir Your Name Filme Completo Dublado Online', ['your name', null, null]],
    ['Naruto Episódio 1 - 2ª Temporada', ['naruto', 2, 1]],
    ['Lista de Episódios', ['', null, null]],
    ['Clique para assistir o Episódio 1', ['', null, 1]],
    ['Naruto Todos os Episódios', ['naruto', null, null]],
    ['Your Name - 2016 Dublado', ['your name', null, null]],
  ])('%s', (text, expected) => expect(said(text)).toEqual(expected))
})

it('readDub: dublado, legendado, ou não diz', () => {
  expect(readDub('Naruto Dublado', false)).toBe(true)
  expect(readDub('Naruto Legendado', false)).toBe(false)
  expect(readDub('Naruto Dublado e Legendado', false)).toBeNull()
  expect(readDub('Naruto', true)).toBeNull()
  expect(readDub('Naruto Dual Áudio', true)).toBe(true)
  expect(readDub('Naruto Dual Audio', false)).toBeNull()
})

const read = (html: string, url = 'https://meusite.test/x') => {
  const page = parsePage(html, url)
  return page.media.map((m) => toVideo(m, url, page.portuguese))
}
const brief = (v: Video) => [v.names.at(-1), v.season, v.episode, v.dubbed, v.link.split('/').at(-1)]

describe('parsePage', () => {
  it('página de um episódio com o vídeo no player', () => {
    const [v, ...rest] = read(
      `<html lang="pt-BR"><head><title>Naruto Dublado Episódio 5 - Meu Site</title></head><body>
       <nav><a href="/legendados">Animes Legendados</a></nav><h1>Naruto Dublado – Episódio 5</h1>
       <video><source src="/v/abc.mp4" type="video/mp4"></video><aside><h3>Bleach Legendado</h3></aside></body></html>`,
    )
    expect(rest).toEqual([])
    expect(brief(v)).toEqual(['naruto', null, 5, true, 'abc.mp4'])
    expect(v.link).toBe('https://meusite.test/v/abc.mp4')
  })

  it('endereço do vídeo dentro do script do player, com barras escapadas', () => {
    const [v] = read(`<h1>Bleach Episódio 2 Dublado</h1><script>jwplayer().setup({"file":"https:\\/\\/cdn.test\\/b\\/2.m3u8?t=1\\u0026k=2"})</script>`)
    expect(v.link).toBe('https://cdn.test/b/2.m3u8?t=1&k=2')
    expect(v.episode).toBe(2)
  })

  it('página da temporada: cada link leva o episódio e a seção em que está', () => {
    const videos = read(
      `<h1>Attack on Titan 2ª Temporada</h1>
       <h2>Dublado</h2><p>Episódio 01: <a href="/d1-720.mp4">720p</a> <a href="/d1.mp4">1080p</a></p><p>Episódio 02: <a href="/d2.mp4">Assistir</a></p>
       <h2>Legendado</h2><p>Episódio 01: <a href="/l1.mp4">1080p</a></p>`,
    )
    expect(videos.map(brief)).toEqual([
      ['attack on titan', 2, 1, true, 'd1-720.mp4'],
      ['attack on titan', 2, 1, true, 'd1.mp4'],
      ['attack on titan', 2, 2, true, 'd2.mp4'],
      ['attack on titan', 2, 1, false, 'l1.mp4'],
    ])
    expect(videos[1].title).toBe('Attack on Titan 2ª Temporada Episódio 1 1080p')
  })

  it('o título mostrado é o da página, não o do botão nem o do arquivo', () => {
    const [v] = read('<h1>A Viagem de Chihiro</h1><a href="/v/xyz.mp4">Clique aqui</a>')
    expect(v.title).toBe('A Viagem de Chihiro')
    expect(v.names).toContain('viagem de chihiro')
  })

  it('abas: o painel diz se é dublado', () => {
    const videos = read(
      `<h1>Naruto Episódio 1</h1><ul><li><a href="#dublado">Dublado</a></li><li><a href="#legendado">Legendado</a></li></ul>
       <div id="dublado"><video src="/d.mp4"></video></div><div id="legendado"><video src="/l.mp4"></video></div>`,
    )
    expect(videos.map((v) => v.dubbed)).toEqual([true, false])
  })

  it('abas só com texto: o 1º nome é do 1º player, em qualquer ordem', () => {
    const page = (a: string, b: string) =>
      read(`<h1>Naruto Episódio 5</h1><ul><li>${a}</li><li>${b}</li></ul><div id="t1"><video src="/1.mp4"></video></div><div id="t2"><video src="/2.mp4"></video></div>`)
    expect(page('Legendado', 'Dublado').map((v) => v.dubbed)).toEqual([false, true])
    expect(page('Dublado', 'Legendado').map((v) => v.dubbed)).toEqual([true, false])
  })

  it('abas sem um player para cada: não chuta', () => {
    const videos = read('<h1>Naruto Episódio 5</h1><ul><li>Legendado</li><li>Dublado</li></ul><video src="/1.mp4"></video>')
    expect(videos.map((v) => v.dubbed)).toEqual([null])
  })

  it('tabela com uma coluna para cada áudio', () => {
    const videos = read(
      `<h1>Naruto</h1><table><tr><th>Episódio</th><th>Legendado</th><th>Dublado</th></tr>
       <tr><td>Episódio 5</td><td><a href="/v/l.mp4">Baixar</a></td><td><a href="/v/d.mp4">Baixar</a></td></tr>
       <tr><td>Episódio 6</td><td><a href="/v/l6.mp4">Baixar</a></td><td><a href="/v/d6.mp4">Baixar</a></td></tr></table>`,
    )
    expect(videos.map((v) => [v.episode, v.dubbed])).toEqual([[5, false], [5, true], [6, false], [6, true]])
  })

  it('relacionados, anterior e próximo não mudam o episódio nem o áudio da página', () => {
    const page = (kind: string) =>
      read(
        `<h1>Naruto ${kind} Episódio 5</h1><a href="/4"><h4>Episódio 4</h4></a><span>Próximo: Episódio 6</span>
         <h2>Relacionados</h2><article><a href="/b"><h3>Bleach Episódio 12 Dublado</h3></a></article>
         <script>jwplayer("p").setup({file:"https://cdn.test/a.mp4"})</script>`,
      ).map(brief)
    expect(page('Legendado')).toEqual([['naruto', null, 5, false, 'a.mp4']])
    expect(page('Dublado')).toEqual([['naruto', null, 5, true, 'a.mp4']])
  })

  it('números de opção, tamanho e total de episódios não são o episódio', () => {
    const html = (body: string) => `<h1>Naruto Episódio 5</h1>${body}`
    for (const body of [
      '<button data-src="/a.mp4">Dublado 1</button><button data-src="/b.mp4">Dublado 2</button>',
      '<a href="/a.mp4">Baixar 720p - 350 MB</a>',
      '<li>Episódios: 220</li><video src="/a.mp4"></video>',
      '<span>05-12-2023</span><video src="/a.mp4"></video>',
      '<video src="/720.mp4"></video>',
    ]) {
      const videos = read(html(body))
      expect(videos.length).toBeGreaterThan(0)
      expect(videos.every((v) => v.episode === 5 && v.end === undefined && v.names.includes('naruto'))).toBe(true)
    }
    expect(read('<h1>A Viagem de Chihiro Dublado</h1><video src="/v/720.mp4"></video>')[0].episode).toBeNull()
  })

  it('endereço sem o site no script, e og:video repetido no botão', () => {
    const script = (file: string) => read(`<h1>Naruto Dublado Episódio 5</h1><script>p.setup({file:"${file}"})</script>`).map((v) => v.link)
    expect(script('/videos/5.mp4')).toEqual(['https://meusite.test/videos/5.mp4'])
    expect(script('//cdn.test/5.mp4')).toEqual(['https://cdn.test/5.mp4'])
    const [v] = read('<meta property="og:video" content="https://meusite.test/a.mp4"><h1>Naruto Episódio 5</h1><button data-src="/a.mp4">Dublado</button>')
    expect(v.dubbed).toBe(true)
  })

  it('a qualidade é a de cada link, não a lista do título', () => {
    const videos = read('<h1>Naruto Dublado Episódio 5 HD 720p / 1080p</h1><a href="/a.mp4">360p</a><a href="/b.mp4">1080p</a>')
    expect(videos.map((v) => v.title)).toEqual(['Naruto Dublado Episódio 5 HD 360p', 'Naruto Dublado Episódio 5 HD 1080p'])
  })

  it('várias temporadas na página: a seção diz qual', () => {
    const videos = read(
      `<h1>Breaking Bad 1ª a 5ª Temporada Dublado</h1><h2>1ª Temporada</h2><p>Episódio 1 <a href="/1.mp4">Assistir</a></p>
       <h2>2ª Temporada</h2><p>Episódio 1 <a href="/2.mp4">Assistir</a></p>`,
    )
    expect(videos.map((v) => [v.names.includes('breaking bad'), v.season, v.episode])).toEqual([[true, 1, 1], [true, 2, 1]])
  })

  const facts = (html: string, url?: string) => read(html, url).map((v) => [v.link.split('/').at(-1), v.season, v.episode, v.dubbed])

  it('rótulos em cima dos links: cada um vale até o próximo', () => {
    const block = (kind: string, l: string) => `<p><b>${kind}</b></p><p><a href="/${l}1.mp4">Episódio 1</a></p><p><a href="/${l}2.mp4">Episódio 2</a></p>`
    const d = [['d1.mp4', null, 1, true], ['d2.mp4', null, 2, true]]
    const l = [['l1.mp4', null, 1, false], ['l2.mp4', null, 2, false]]
    expect(facts(`<title>Naruto Dublado</title><h1>Naruto</h1>${block('Dublado', 'd')}${block('Legendado', 'l')}`)).toEqual([...d, ...l])
    expect(facts(`<h1>Naruto</h1>${block('Legendado', 'l')}${block('Dublado', 'd')}`)).toEqual([...l, ...d])
    expect(
      facts('<h1>Naruto</h1><li>Episódio 1 Legendado: <a href="/l.mp4">Assistir</a></li><li>Episódio 1 Dublado: <a href="/d.mp4">Assistir</a></li>'),
    ).toEqual([['l.mp4', null, 1, false], ['d.mp4', null, 1, true]])
  })

  it('frase ou cartão de outro anime não muda o áudio da página', () => {
    const page = (kind: string, before: string) => facts(`<h1>Naruto ${kind} Episódio 5</h1>${before}<video src="/a.mp4"></video>`)[0][3]
    expect(page('Legendado', '<p>Em breve a versão dublada!</p>')).toBe(false)
    expect(page('Legendado', '<article><h3>Bleach Episódio 12 Dublado</h3></article>')).toBe(false)
    expect(page('Legendado', '<span>Bleach Dublado</span>')).toBe(false)
    expect(page('Dublado', '<article><h3>Bleach Legendado</h3></article>')).toBe(true)
  })

  it('a temporada pode vir depois do episódio, num subtítulo, no <title> ou no endereço', () => {
    const v = '<video src="/a.mp4"></video>'
    const right = [['a.mp4', 2, 5, true]]
    expect(facts(`<h1>Naruto Dublado Episódio 5 - 2ª Temporada</h1>${v}`)).toEqual(right)
    expect(read(`<h1>Naruto Dublado Episódio 5 - 2ª Temporada</h1>${v}`)[0].title).toBe('Naruto Dublado Episódio 5 - 2ª Temporada')
    expect(facts(`<h1>Naruto Dublado - Episódio 5</h1><h2>2ª Temporada</h2>${v}`)).toEqual(right)
    expect(facts(`<title>Naruto 2ª Temporada Episódio 5 Dublado</title><h1>Naruto Episódio 5</h1>${v}`)).toEqual(right)
    expect(facts(`<h1>Naruto Dublado Episódio 5</h1>${v}`, 'https://meusite.test/naruto/temporada-2/episodio-5')).toEqual(right)
  })

  it('um h1 por episódio, ou a legenda embaixo do player', () => {
    const right = [['a.mp4', null, 1, true], ['b.mp4', null, 2, true]]
    const h1s = '<h1>Episódio 1</h1><video src="/a.mp4"></video><h1>Episódio 2</h1><video src="/b.mp4"></video>'
    expect(facts(`<title>Naruto Dublado</title>${h1s}`)).toEqual(right)
    expect(facts(`<h1>Naruto Dublado</h1>${h1s}`)).toEqual(right)
    const box = (f: string, n: number) => `<div><div><video src="/${f}.mp4"></video></div><p>Episódio ${n}</p></div>`
    expect(facts(`<h1>Naruto Dublado</h1>${box('a', 1)}${box('b', 2)}`)).toEqual(right)
    const above = (f: string, n: number) => `<div>Episódio ${n}</div><div><video src="/${f}.mp4"></video></div>`
    expect(facts(`<h1>Naruto Dublado</h1>${above('a', 1)}${above('b', 2)}`)).toEqual(right)
  })

  it('abas: vários formatos são um player só, e propaganda não conta', () => {
    const tabs = '<h1>Naruto Episódio 5</h1><ul><li>Legendado</li><li>Dublado</li></ul>'
    const player = (f: string) => `<video><source src="/${f}.mp4"><source src="/${f}.webm"></video>`
    expect(read(tabs + player('l')).map((v) => v.dubbed)).toEqual([null, null])
    expect(read(tabs + player('l') + player('d')).map((v) => v.dubbed)).toEqual([false, false, true, true])
    const page = parsePage(`${tabs}<iframe src="https://ads.test/b"></iframe><iframe src="/player?id=5"></iframe>`, 'https://meusite.test/x')
    expect(page.frames[1].dubTexts.some((t) => readDub(t, true) !== null)).toBe(false)
  })

  it('página malformada e enorme não trava a leitura', () => {
    const began = performance.now()
    read('<h1>N</h1>' + '<a href="x '.repeat(20_000))
    expect(performance.now() - began).toBeLessThan(2_000)
  })

  it('o subtítulo "Lista de Episódios" não é o nome do anime', () => {
    const [v] = read('<h1>Naruto Dublado</h1><h2>Lista de Episódios</h2><ul><li><a href="/a.mp4">Episódio 1</a></li></ul>')
    expect([v.names[0], v.episode, v.dubbed]).toEqual(['naruto', 1, true])
  })

  it('lista com vários animes na mesma página', () => {
    const m = (hash: string, dn: string) => `magnet:?xt=urn:btih:${hash.repeat(40)}&amp;dn=${dn}`
    const videos = read(
      `<h1>Animes Dublados</h1><a href="${m('a', 'Naruto+S01E05+Dublado')}">Magnet</a><a href="${m('b', 'x')}">Bleach Episódio 3</a>`,
    )
    expect(videos.map((v) => [v.names[0], v.season, v.episode, v.dubbed])).toEqual([
      ['naruto', 1, 5, true],
      ['bleach', null, 3, true],
    ])
  })
})

describe('nomes', () => {
  const wanted = (over: Partial<Wanted>): Wanted => ({ title: 'Naruto', movie: false, code: '', episode: 5, targets: [{ key: 'naruto', season: 1 }], ...over })
  const video = (text: string, kind: Video['kind'] = 'video') => toVideo({ link: 'https://a.test/v', kind, heading: text, texts: [text], dubTexts: [] }, 'p', true)

  it('casa só com o anime, a temporada e o episódio pedidos', () => {
    expect(matches(video('Naruto Episódio 5'), wanted({}))).toBe('exact')
    expect(matches(video('Naruto 05 Dublado'), wanted({}))).toBe('exact')
    expect(matches(video('Naruto Episódio 6'), wanted({}))).toBeNull()
    expect(matches(video('Naruto Shippuden Episódio 5'), wanted({}))).toBeNull()
    expect(matches(video('Naruto 2ª Temporada Episódio 5'), wanted({}))).toBeNull()
    expect(matches(video('Naruto 2 Episódio 5'), wanted({ targets: [{ key: 'naruto', season: 2 }] }))).toBe('exact')
    expect(matches(video('Mob Psycho 100 Episódio 5'), wanted({ targets: [{ key: 'mobpsycho100', season: 1 }] }))).toBe('exact')
  })

  it('torrent com a temporada inteira é pacote; vídeo sem episódio não serve', () => {
    expect(matches(video('Naruto Completo Dublado', 'torrent'), wanted({}))).toBe('pack')
    expect(matches(video('Naruto Episódios 1 a 20', 'torrent'), wanted({}))).toBe('pack')
    expect(matches(video('Naruto Episódios 6 a 20', 'torrent'), wanted({}))).toBeNull()
    expect(matches(video('Naruto Dublado'), wanted({}))).toBeNull()
  })

  it('filme: vale o nome, e o ano separa a refilmagem', () => {
    const film = wanted({ movie: true, episode: null, year: 2021, targets: [{ key: 'duna', season: 1 }] })
    expect(matches(video('Duna (2021) Dublado'), film)).toBe('exact')
    expect(matches(video('Duna 2021 Dublado'), film)).toBe('exact')
    expect(matches(video('Duna Dublado'), film)).toBe('exact')
    expect(matches(video('Duna (1984) Dublado'), film)).toBeNull()
    expect(matches(video('Duna Episódio 1'), film)).toBeNull()
  })

  it('refilmagem de série, "O Filme" e a série inteira não se confundem', () => {
    const old = wanted({ year: 2001 })
    expect(matches(video('Naruto (2021) Episódio 5'), old)).toBeNull()
    expect(matches(video('Naruto 2021 Episódio 5'), old)).toBeNull()
    expect(matches(video('Naruto (2002) Episódio 5'), old)).toBe('exact')
    const film = wanted({ movie: true, episode: null })
    expect(matches(video('Naruto Completo Dublado Torrent', 'torrent'), film)).toBeNull()
    expect(matches(video('Naruto - O Filme Dublado', 'torrent'), film)).toBe('exact')
    expect(matches(video('Naruto - O Filme Dublado', 'torrent'), wanted({}))).toBeNull()
    expect(matches(video('Naruto - 2002 - Dublado', 'torrent'), old)).toBe('pack')
    expect(matches(video('Naruto 1ª a 3ª Temporada', 'torrent'), wanted({ targets: [{ key: 'naruto', season: 2 }] }))).toBe('pack')
  })

  it('continuações e apelidos', () => {
    const keys = (n: Partial<Names>, season: number | null, aliases = {}) =>
      targetsOf({ title: '', names: [], ...n }, season, aliases).map((t) => `${t.key} ${t.season}`)
    expect(keys({ names: ['Attack on Titan Season 2'] }, null)).toEqual(['attackontitan 2'])
    expect(keys({ names: ['Overlord II'], sequel: true }, null)).toEqual(['overlordii 1', 'overlord 2'])
    expect(keys({ names: ['Fairy Tail', 'Fairy Tail 2'], sequel: true, before: ['Fairy Tail'] }, null)).toEqual(['fairytail2 1', 'fairytail 2'])
    expect(keys({ names: ['Spy×Family'] }, 1)).toEqual(['spyxfamily 1'])
    expect(keys({ names: ['Saint Seiya'] }, null, { 'Cavaleiros do Zodíaco': 'Saint Seiya' })).toEqual(['saintseiya 1', 'cavaleirosdozodiaco 1'])
  })
})

it('pageAddress: só páginas do mesmo site, sem repetir a mesma', () => {
  const root = new URL('https://www.meusite.test/')
  expect(pageAddress('http://meusite.test/a?utm_source=x#topo', root)).toBe('https://www.meusite.test/a')
  expect(pageAddress('https://outro.test/a', root)).toBeNull()
  expect(pageAddress('https://meusite.test/capa.jpg', root)).toBeNull()
  expect(pageAddress('https://meusite.test/wp-admin/x', root)).toBeNull()
  expect(pageAddress('mailto:a@b.c', root)).toBeNull()
  expect(pageAddress('https://meusite.test/a?b=2&a=1', root)).toBe(pageAddress('https://meusite.test/a?a=1&b=2', root))
})

describe('site inteiro', () => {
  const closers: (() => void)[] = []
  afterEach(() => closers.splice(0).forEach((c) => c()))
  const listen = async (server: ReturnType<typeof createServer>) => {
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    closers.push(() => server.close())
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }
  const naruto: Wanted = { title: 'Naruto', movie: false, code: '', episode: 1, targets: [{ key: 'naruto', season: 1 }] }

  async function start(pages: Record<string, string>, options: Partial<SiteOptions> = {}) {
    const asked: string[] = []
    const url = await listen(
      createServer((req, res) => {
        asked.push(req.url!)
        const body = pages[req.url!]
        res.writeHead(body === undefined ? 404 : 200, { 'content-type': req.url!.endsWith('.xml') ? 'application/xml' : 'text/html; charset=utf-8' })
        res.end(body)
      }),
    )
    let time = 0
    const logs: string[] = []
    const site = createSite({
      url: `${url}/`,
      onlyDubbed: true,
      pauseMs: 0,
      now: () => time,
      log: (m) => logs.push(m),
      lookup: async (id) => ({ ...naruto, episode: Number(id.split(':').at(-1)) }),
      ...options,
    })
    return { url, site, asked, logs, later: (ms: number) => (time += ms) }
  }

  const episode = (n: number, kind = 'Dublado') => `<h1>Naruto ${kind} Episódio ${n}</h1><iframe src="/player?id=${kind}${n}"></iframe>`
  const pages = () => ({
    '/': '<a href="/animes/naruto">Naruto</a> <a href="https://outro.test/">fora</a>',
    '/animes/naruto': '<h1>Naruto</h1><a href="/naruto-1">1</a><a href="/naruto-1-leg">1 leg</a>',
    '/naruto-1': episode(1),
    '/naruto-1-leg': episode(1, 'Legendado'),
    '/player?id=Dublado1': '<title>Player</title><video src="/v/d1.mp4"></video>',
    '/player?id=Legendado1': '<title>Player</title><video src="/v/l1.mp4"></video>',
    '/sitemap.xml': '',
  })

  it('segue os links, abre os players e o ViStream recebe só o dublado', async () => {
    const { url, site, logs } = await start(pages())
    await site.crawl()
    const addon = await fetchManifest(`${await listen(createMyAddon({ load: async () => '{"torrents":[]}', site }))}/manifest.json`)
    const streams = await fetchStreams(addon, 'series/mal:20:1')
    expect(streams).toEqual([{ addon: 'Meu Site', title: 'Naruto Dublado Episódio 1', details: ['Naruto'], url: `${url}/v/d1.mp4` }])
    expect(await fetchStreams(addon, 'series/mal:20:2')).toEqual([])
    expect(logs.join('\n')).toContain('1 legendados ficaram de fora')
    expect(site.summary().titulos).toEqual({ naruto: ['E1'] })
  })

  it('acha pelo sitemap páginas que ninguém liga', async () => {
    const p: Record<string, string> = pages()
    p['/'] = '<p>oi</p>'
    const { url, site } = await start(p)
    p['/sitemap.xml'] = `<sitemapindex><sitemap><loc>${url}/posts.xml</loc></sitemap></sitemapindex>`
    p['/posts.xml'] = `<urlset><url><loc>${url}/naruto-1</loc></url></urlset>`
    await site.crawl()
    expect(await site.find('series/mal:20:1')).toHaveLength(1)
  })

  it('na hora de assistir, lê de novo a página para pegar o link que ainda vale', async () => {
    const p = pages()
    const { url, site, later } = await start(p)
    await site.crawl()
    p['/player?id=Dublado1'] = '<video src="/v/novo.mp4"></video>'
    expect((await site.find('series/mal:20:1'))[0].link).toBe(`${url}/v/d1.mp4`)
    later(11 * 60_000)
    expect((await site.find('series/mal:20:1'))[0].link).toBe(`${url}/v/novo.mp4`)
  })

  it('site que não diz se é dublado: fica de fora e avisa, a não ser com "tudoDublado"', async () => {
    const p = { '/': '<h1>Naruto Episódio 1</h1><video src="/a.mp4"></video>' }
    const quiet = await start(p)
    await quiet.site.crawl()
    expect(await quiet.site.find('series/mal:20:1')).toEqual([])
    expect(quiet.logs.join('\n')).toContain('"tudoDublado": true')
    const all = await start(p, { allDubbed: true })
    await all.site.crawl()
    expect((await all.site.find('series/mal:20:1'))[0].title).toContain('Naruto Episódio 1 Dublado')
  })

  it('para no limite de páginas, avisa, e diz quando os players são de outro site', async () => {
    const p: Record<string, string> = { '/': Array.from({ length: 30 }, (_, i) => `<a href="/p${i}">x</a>`).join('') }
    for (let i = 0; i < 30; i++) p[`/p${i}`] = '<h1>Naruto Dublado</h1><iframe src="https://player.outro.test/e/1"></iframe>'
    const { site, logs, asked } = await start(p, { maxPages: 10 })
    await site.crawl()
    expect(asked.filter((u) => u.startsWith('/p')).length).toBe(9)
    expect(logs.join('\n')).toMatch(/Parei em 10 páginas[\s\S]*player\.outro\.test \(9\)/)
  })

  it('se os catálogos de nomes falham, o ViStream fica sabendo', async () => {
    const { site } = await start(pages(), { lookup: async () => Promise.reject(new Error('fora do ar')) })
    await site.crawl()
    const base = await listen(createMyAddon({ load: async () => '{"torrents":[]}', site }))
    expect((await fetch(`${base}/stream/series/mal:20:1.json`)).status).toBe(502)
  })

  it('site fora do ar não apaga o que já foi lido', async () => {
    const p: Record<string, string> = pages()
    const { site, logs } = await start(p)
    expect(await site.crawl()).toBe(true)
    for (const key of Object.keys(p)) delete p[key]
    expect(await site.crawl()).toBe(false)
    expect(await site.find('series/mal:20:1')).toHaveLength(1)
    expect(logs.join('\n')).toContain('Não consegui abrir')
  })

  /** um site de mentira, sem rede: a página que não existe dá erro 404 e a que é um Error, falha */
  const fake = (pages: Record<string, string | Error>, asked: string[] = []): SiteOptions['fetchPage'] => async (url) => {
    const { pathname, search } = new URL(url)
    asked.push(pathname + search)
    const body = pages[pathname + search]
    if (body === undefined) throw new Error('erro 404')
    if (body instanceof Error) throw body
    return { url, body }
  }
  const video = (n: number) => `<h1>Naruto Dublado Episódio ${n}</h1><video src="/v/${n}.mp4"></video>`

  it('uma lista que falha na releitura não esconde os episódios; a página apagada sai', async () => {
    const p: Record<string, string | Error> = { '/': '<a href="/lista">x</a>', '/lista': '<a href="/n1">1</a><a href="/n2">2</a>', '/n1': video(1), '/n2': video(2) }
    const { site } = await start({}, { fetchPage: fake(p) })
    await site.crawl()
    p['/lista'] = new Error('erro 500')
    await site.crawl()
    expect(site.summary().videos).toBe(2)
    p['/lista'] = '<a href="/n1">1</a><a href="/n2">2</a>'
    delete p['/n2']
    await site.crawl()
    expect(site.summary().videos).toBe(1)
  })

  it('player que falha por um momento não apaga o episódio', async () => {
    const p: Record<string, string | Error> = { '/': '<h1>Naruto Dublado Episódio 1</h1><iframe src="/player"></iframe>', '/player': '<video src="/v.mp4"></video>' }
    const { site, later } = await start({}, { fetchPage: fake(p) })
    await site.crawl()
    p['/player'] = new Error('erro 503')
    later(11 * 60_000)
    expect(await site.find('series/mal:20:1')).toHaveLength(1)
    await site.crawl()
    expect(await site.find('series/mal:20:1')).toHaveLength(1)
  })

  it('filtros que se combinam ficam para depois das páginas de verdade', async () => {
    const asked: string[] = []
    const p: Record<string, string> = { '/': Array.from({ length: 50 }, (_, i) => `<a href="/?f=${i}">f</a>`).join('') + '<a href="/a">a</a>', '/a': '<a href="/n1">1</a>', '/n1': video(1) }
    for (let i = 0; i < 50; i++) p[`/?f=${i}`] = 'nada'
    const { site } = await start({}, { fetchPage: fake(p, asked), maxPages: 12 })
    await site.crawl()
    expect(site.summary().videos).toBe(1)
  })

  it('endereço que leva a um subdomínio do próprio site', async () => {
    const inner = fake({ '/': '<a href="https://animes.meusite.test/n1">1</a>', '/n1': video(1) })!
    const { site } = await start({}, { url: 'https://meusite.test/', fetchPage: (u) => inner(u.replace('//meusite', '//animes.meusite')) })
    await site.crawl()
    expect(site.summary().videos).toBe(1)
  })

  it('enquanto ainda lê o site, avisa em vez de dizer que não há vídeo', async () => {
    const { site } = await start({}, { fetchPage: fake({ '/': 'oi' }) })
    await expect(site.find('series/mal:20:1')).rejects.toThrow('ainda não abriu')
    await site.crawl()
    expect(await site.find('series/mal:20:1')).toEqual([])
  })

  it('site lento na hora de assistir: vai o link guardado, dentro do tempo do ViStream', async () => {
    let slow = false
    const quick = fake({ '/': video(1) })!
    const { site, later } = await start({}, { fetchPage: async (u) => (slow ? new Promise(() => {}) : quick(u)) })
    await site.crawl()
    slow = true
    later(11 * 60_000)
    const began = Date.now()
    expect(await site.find('series/mal:20:1')).toHaveLength(1)
    expect(Date.now() - began).toBeLessThan(6_000)
  }, 10_000)

  it('fetchPage para de baixar um arquivo enorme servido como página e lê acentos antigos', async () => {
    let sent = 0
    const url = await listen(
      createServer((req, res) => {
        res.writeHead(200, { 'content-type': req.url === '/latin' ? 'text/html; charset=iso-8859-1' : 'text/html' })
        if (req.url === '/latin') return void res.end(Buffer.from('Episódio', 'latin1'))
        const chunk = Buffer.alloc(1024 * 1024)
        const push = () => {
          if (res.destroyed || sent > 100) return void res.end()
          sent++
          res.write(chunk, () => setImmediate(push))
        }
        push()
      }),
    )
    expect(await fetchPage(`${url}/video.php`)).toBeNull()
    expect(sent).toBeLessThan(60)
    expect((await fetchPage(`${url}/latin`))?.body).toBe('Episódio')
  })
})

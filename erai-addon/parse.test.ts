// @vitest-environment node
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  findFeedLink,
  isLoggedOutPage,
  parseAnimePage,
  parseEpisode,
  parseFeed,
  parseMagnet,
  parsePageReleases,
  parseSitemap,
  parseSize,
  parseTorrentLinks,
  releaseShowName,
  torrentInfoHash,
} from './parse.ts'
import { pickReleases, toStream } from './server.ts'

// trecho real de https://www.erai-raws.info/anime-list/black-clover-2nd-season/ (deslogado)
const PAGE = `<main id=main class=site-main><article id=post-62478><div class="inside-article flex_inside_anime"><header class="entry-header entry-header-anime"><h1 class="entry-title" itemprop="headline">Black Clover 2nd Season</h1></header><div class=entry-content><div class=entry-content-poster> <img src=https://www.erai-raws.info/wp-content/uploads/2026/10/Black-Clover-2nd-Season-768x1085.jpg?x15918 loading=lazy></div><div class=entry-content-story><blockquote><p><em>Second season of Black Clover.</em></p></blockquote><p>As tyranny engulfs the Clover Kingdom, Asta&#8217;s squad&nbsp;fights.</p></div><div class=entry-content-buttons><p>More Info:</p> <a class=entry-sub-content-buttons target=_blank href=https://anidb.net/anime/19433>AniDB</a> <a class=entry-sub-content-buttons target=_blank href=https://anilist.co/anime/195604>AniList</a> <a class=entry-sub-content-buttons target=_blank href=https://kitsu.app/anime/50024>Kitsu</a> <a class=entry-sub-content-buttons target=_blank href=https://myanimelist.net/anime/61967>MAL</a></div><div class=entry-content-related><p>Related Anime:</p><ul><li> <a href=https://www.erai-raws.info/anime-list/black-clover-tv/ >Black Clover (TV)</a> </li> <li> <a href=https://www.erai-raws.info/anime-list/mugyutto-black-clover/ >Mugyutto! Black Clover</a> </li></ul></div></div><div class=load_page><div class="div_view div_refresh"><div class=type_news_arv_list><h4> <a class=load_more_links_log href="https://www.erai-raws.info/account-login/">Log in</a> to see the content of the website.</h4></div></div></div></div></article>`

const HASH = 'c12fe1c06bba254a9dc9f519b335aa7c1367a88a'

describe('parseSitemap', () => {
  it('lê slug e data de cada anime', () => {
    const xml = `<urlset><url><loc>https://www.erai-raws.info/anime-list/18if/</loc><lastmod>2021-07-07T13:59:48-07:00</lastmod></url><url><loc>https://www.erai-raws.info/anime-list/black-clover-2nd-season/</loc></url><url><loc>https://www.erai-raws.info/news/x/</loc></url></urlset>`
    expect(parseSitemap(xml)).toEqual([
      { slug: '18if', url: 'https://www.erai-raws.info/anime-list/18if/', lastmod: '2021-07-07T13:59:48-07:00' },
      { slug: 'black-clover-2nd-season', url: 'https://www.erai-raws.info/anime-list/black-clover-2nd-season/' },
    ])
  })
})

describe('parseAnimePage', () => {
  it('tira nome, capa, sinopse, ids e relacionados da página pública', () => {
    const info = parseAnimePage(PAGE, 'black-clover-2nd-season')
    expect(info).toMatchObject({
      name: 'Black Clover 2nd Season',
      poster: 'https://www.erai-raws.info/wp-content/uploads/2026/10/Black-Clover-2nd-Season-768x1085.jpg',
      kitsuId: '50024',
      malId: '61967',
      anilistId: '195604',
      anidbId: '19433',
      related: ['black-clover-tv', 'mugyutto-black-clover'],
    })
    expect(info.description).toContain('Second season of Black Clover.')
    expect(info.description).toContain('Asta’s squad fights.')
  })
  it('guarda o nome do Kitsu quando o link não traz o número', () => {
    const info = parseAnimePage(PAGE.replace('kitsu.app/anime/50024', 'kitsu.app/anime/one-piece'), 'one-piece')
    expect(info.kitsuId).toBeUndefined()
    expect(info.kitsuSlug).toBe('one-piece')
  })
  it('sabe quando a página veio sem o conteúdo de membros', () => {
    expect(isLoggedOutPage(PAGE)).toBe(true)
    expect(isLoggedOutPage('<table class=release-links></table>')).toBe(false)
  })
  it('não confunde o CSS da página com o aviso de login', () => {
    const logged = '<style>.load_more_links_log{text-align:center}</style><table class=release-links></table>'
    expect(isLoggedOutPage(logged)).toBe(false)
  })
  it('acha o link do feed RSS da conta', () => {
    const html = `<input readonly value="https://www.erai-raws.info/feed/?res=1080p&amp;type=magnet&amp;token=abc123def456">`
    expect(findFeedLink(html)).toBe('https://www.erai-raws.info/feed/?res=1080p&type=magnet&token=abc123def456')
    expect(findFeedLink('<a href="/feed/">x</a>')).toBeUndefined()
  })
  it('acha links de .torrent com o nome do lançamento', () => {
    const html = `<tr><td>[Erai-raws] X - 03 [1080p]</td><td><a href="/wp-content/torrents/x-03.torrent">T</a></td></tr>`
    expect(parseTorrentLinks(html)).toEqual([
      { title: '[Erai-raws] X - 03 [1080p]', url: 'https://www.erai-raws.info/wp-content/torrents/x-03.torrent' },
    ])
  })
})

describe('parseEpisode', () => {
  it.each([
    ['[Erai-raws] Black Clover 2nd Season - 01 [1080p CR WEB-DL AVC AAC][MultiSub][ABCD1234]', { episode: 1 }],
    ['[Erai-raws] Re:Zero - Starting Life - 05v2 [720p][Multiple Subtitle]', { episode: 5 }],
    ['[Erai-raws] One Piece - 1150 [1080p]', { episode: 1150 }],
    ['[Erai-raws] Black Clover - 01 ~ 12 [1080p][Batch]', { episode: 1, episodeEnd: 12 }],
    ['[Erai-raws] Kimi no Na wa. [1080p]', { episode: null }],
    ['[Erai-raws] Show - 12 END [1080p]', { episode: 12 }],
  ])('%s', (title, expected) => {
    expect(parseEpisode(title)).toEqual(expected)
  })
  it('acha o nome do anime no lançamento', () => {
    expect(releaseShowName('[Erai-raws] Black Clover 2nd Season - 01 [1080p]')).toBe('black clover 2nd season')
    expect(releaseShowName('[Erai-raws] Re:Zero - Starting Life - 05v2 [720p]')).toBe('re zero starting life')
  })
})

describe('magnets e feed', () => {
  it('lê magnet em hex e em base32', () => {
    expect(parseMagnet(`magnet:?xt=urn:btih:${HASH.toUpperCase()}&dn=Ep%2001&tr=udp%3A%2F%2Fa%3A1`)).toEqual({
      infoHash: HASH,
      name: 'Ep 01',
      trackers: ['udp://a:1'],
    })
    expect(parseMagnet('magnet:?xt=urn:btih:YEX6DQDLXISUVHOJ6UM3GNNKPQJWPKEK')?.infoHash).toBe(HASH)
  })
  it('lê itens do RSS com magnet, campo de hash ou só .torrent', () => {
    const xml = `<rss><channel>
      <item><title><![CDATA[[Erai-raws] Black Clover 2nd Season - 02 [1080p][MultiSub]]]></title>
        <link>magnet:?xt=urn:btih:${HASH}&amp;dn=x&amp;tr=http%3A%2F%2Fnyaa.tracker.wf%3A7777%2Fannounce</link>
        <erai:size>1.4 GiB</erai:size><erai:subtitles>[us][br][mx]</erai:subtitles><pubDate>Sun, 20 Dec 2026 10:00:00 +0000</pubDate></item>
      <item><title>[Erai-raws] Black Clover 2nd Season - 01 [720p]</title><link>https://example.com/x</link><erai:infohash>${'a'.repeat(40)}</erai:infohash></item>
      <item><title>[Erai-raws] Black Clover 2nd Season - 03 [480p]</title><link>https://www.erai-raws.info/x.torrent</link></item>
    </channel></rss>`
    const { releases, torrentOnly } = parseFeed(xml)
    expect(releases).toHaveLength(2)
    expect(releases[0]).toMatchObject({
      infoHash: HASH,
      episode: 2,
      resolution: '1080p',
      size: parseSize('1.4 GiB'),
      subtitles: 'us, br, mx',
      trackers: ['http://nyaa.tracker.wf:7777/announce'],
    })
    expect(releases[1]).toMatchObject({ infoHash: 'a'.repeat(40), episode: 1, resolution: '720p' })
    expect(torrentOnly).toEqual([{ title: '[Erai-raws] Black Clover 2nd Season - 03 [480p]', url: 'https://www.erai-raws.info/x.torrent' }])
  })
  it('pega os magnets da página de membro', () => {
    const html = `<table class=release-links><tr><td>[Erai-raws] Black Clover 2nd Season - 04 [1080p]</td><td><a href="magnet:?xt=urn:btih:${HASH}">Magnet</a></td></tr>
      <tr><td><a href='magnet:?xt=urn:btih:${'b'.repeat(40)}&amp;dn=%5BErai-raws%5D%20Black%20Clover%202nd%20Season%20-%2004%20%5B720p%5D'>M</a></td></tr></table>`
    const list = parsePageReleases(html)
    expect(list.map((r) => [r.episode, r.resolution])).toEqual([
      [4, '1080p'],
      [4, '720p'],
    ])
    expect(list[0].title).toContain('Black Clover 2nd Season - 04')
  })
})

describe('torrentInfoHash', () => {
  it('é o SHA-1 do dicionário info', () => {
    const info = 'd6:lengthi5e4:name5:a.mkv12:piece lengthi16384e6:pieces20:aaaaaaaaaaaaaaaaaaaae'
    const torrent = Buffer.from(`d8:announce14:http://t/annou4:info${info}e`, 'latin1')
    expect(torrentInfoHash(torrent)).toBe(createHash('sha1').update(Buffer.from(info, 'latin1')).digest('hex'))
  })
  it('recusa arquivo quebrado', () => {
    expect(() => torrentInfoHash(Buffer.from('d4:infod'))).toThrow()
  })
})

describe('escolha dos vídeos', () => {
  const rel = (title: string, hash: string) => ({ title, infoHash: hash.repeat(40), trackers: [], ...parseEpisode(title), resolution: title.match(/(\d+p)/)?.[1] })
  const list = [
    rel('[Erai-raws] X - 01 [720p]', 'a'),
    rel('[Erai-raws] X - 01 [1080p]', 'b'),
    rel('[Erai-raws] X - 02 [1080p]', 'c'),
    rel('[Erai-raws] X - 01 ~ 12 [1080p]', 'd'),
  ]
  it('pega só o episódio pedido, sem pacotes, melhor resolução primeiro', () => {
    expect(pickReleases(list, 1).map((r) => r.infoHash[0])).toEqual(['b', 'a'])
  })
  it('sem episódio avulso, oferece o pacote que cobre o episódio', () => {
    expect(pickReleases(list, 5).map((r) => r.infoHash[0])).toEqual(['d'])
    expect(pickReleases(list, 13)).toEqual([])
    expect(toStream(list[3]).title).toContain('📦 Pacote 1–12')
  })
  it('filme: tudo o que não é pacote; só pacotes, então os pacotes', () => {
    expect(pickReleases([rel('[Erai-raws] Filme [1080p]', 'f')], null).map((r) => r.infoHash[0])).toEqual(['f'])
    expect(pickReleases([list[3]], null).map((r) => r.infoHash[0])).toEqual(['d'])
  })
  it('monta o vídeo no formato do Stremio que o ViStream entende', () => {
    const s = toStream({ ...list[1], size: parseSize('1.4 GiB') })
    expect(s.infoHash).toBe('b'.repeat(40))
    expect(s.title.split('\n')[0]).toBe('[Erai-raws] X - 01 [1080p]')
    expect(s.title).toContain('💾 1.40 GB')
    expect(s.sources[0]).toMatch(/^tracker:/)
  })
})

describe('feed real da Erai-raws', () => {
  it('lê o feed por anime (type=magnet)', async () => {
    const { readFileSync } = await import('node:fs')
    const xml = readFileSync(new URL('./fixtures/feed-black-clover-2nd-season.xml', import.meta.url), 'utf8')
    const { releases } = parseFeed(xml)
    expect(releases).toHaveLength(6)
    expect(releases[0]).toMatchObject({
      title: '[Erai-raws] Black Clover 2nd Season - 12 [1080p CR WEBRip HEVC AAC][MultiSub][C4A62C19].mkv',
      infoHash: '035cc1c255f15fd357da48a6ca43a8ab2f8abc61',
      episode: 12,
      resolution: '1080p',
      size: parseSize('618.55MB'),
      subtitles: 'us, br, mx, es, sa, fr, de, it, ru, pl',
    })
    expect(releases[0].trackers.length).toBeGreaterThan(3)
  })
})

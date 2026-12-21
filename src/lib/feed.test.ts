import { describe, expect, it } from 'vitest'
import { formatBytes, parseFeed, parseSize } from './feed'

const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10'

const rss = (items: string, extra = '') =>
  `<?xml version="1.0"?><rss version="2.0" ${extra}><channel><title>Meu feed</title>${items}</channel></rss>`

describe('parseFeed', () => {
  it('lê RSS com enclosure .torrent', () => {
    const feed = parseFeed(
      rss(`<item>
        <title>Sintel</title>
        <guid>abc</guid>
        <pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate>
        <enclosure url="https://example.com/sintel.torrent" length="1468006400" type="application/x-bittorrent"/>
      </item>`),
    )
    expect(feed.title).toBe('Meu feed')
    expect(feed.items).toEqual([
      {
        id: 'abc',
        title: 'Sintel',
        date: '2026-12-21T10:00:00.000Z',
        size: 1468006400,
        torrentUrl: 'https://example.com/sintel.torrent',
      },
    ])
  })

  it('lê magnet em <link>', () => {
    const magnet = `magnet:?xt=urn:btih:${HASH}&amp;dn=Sintel`
    const [item] = parseFeed(rss(`<item><title>Sintel</title><link>${magnet}</link></item>`)).items
    expect(item.magnet).toBe(`magnet:?xt=urn:btih:${HASH}&dn=Sintel`)
    expect(item.torrentUrl).toBeUndefined()
    expect(item.id).toBe(item.magnet)
  })

  it('monta o magnet de um item que só tem info hash, com seeds e tamanho', () => {
    const [item] = parseFeed(
      rss(
        `<item><title>Filme livre</title><link>https://example.com/view/1</link>
          <x:infoHash>${HASH}</x:infoHash><x:seeders>120</x:seeders><x:leechers>7</x:leechers>
          <x:size>1.5 GiB</x:size></item>`,
        'xmlns:x="https://example.com/ns"',
      ),
    ).items
    expect(item.magnet).toBe(`magnet:?xt=urn:btih:${HASH}&dn=Filme%20livre`)
    expect(item.torrentUrl).toBeUndefined()
    expect(item.seeders).toBe(120)
    expect(item.leechers).toBe(7)
    expect(item.size).toBe(1610612736)
  })

  it('aceita <link> http que termina em .torrent', () => {
    const [item] = parseFeed(
      rss('<item><title>A</title><link>https://example.com/a.torrent?x=1</link></item>'),
    ).items
    expect(item.torrentUrl).toBe('https://example.com/a.torrent?x=1')
  })

  it('lê Atom', () => {
    const feed = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>
      <entry><title>Ep 1</title><id>tag:1</id><updated>2026-12-20T00:00:00Z</updated>
        <link rel="alternate" href="https://example.com/p/1"/>
        <link rel="enclosure" type="application/x-bittorrent" href="https://example.com/dl/1" length="100"/>
      </entry></feed>`)
    expect(feed.title).toBe('Atom')
    expect(feed.items).toEqual([
      {
        id: 'tag:1',
        title: 'Ep 1',
        date: '2026-12-20T00:00:00.000Z',
        size: 100,
        torrentUrl: 'https://example.com/dl/1',
      },
    ])
  })

  it('descarta item sem torrent e aceita feed vazio', () => {
    expect(parseFeed(rss('<item><title>Notícia</title><link>https://example.com/n</link></item>')).items).toEqual([])
    expect(parseFeed(rss('')).items).toEqual([])
  })

  it('recusa o que não é feed', () => {
    for (const text of ['<html>', 'não é xml', '', '<html><body>oi</body></html>']) {
      expect(() => parseFeed(text)).toThrow('Isso não parece um feed XML.')
    }
  })
})

describe('tamanhos', () => {
  it('parseSize entende bytes e unidades', () => {
    expect(parseSize('1468006400')).toBe(1468006400)
    expect(parseSize('1.5 GiB')).toBe(1610612736)
    expect(parseSize('700 MB')).toBe(734003200)
    expect(parseSize('2 KiB')).toBe(2048)
    expect(parseSize('grande')).toBeUndefined()
  })

  it('formatBytes usa vírgula e unidade', () => {
    expect(formatBytes(1610612736)).toBe('1,5 GB')
    expect(formatBytes(734003200)).toBe('700 MB')
    expect(formatBytes(512)).toBe('512 B')
  })
})

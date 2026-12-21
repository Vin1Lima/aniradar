import { describe, expect, it } from 'vitest'
import { buildAniListEpisodes, parseStreamingEpisodes } from './episodes'

const CR = (n: number, title: string) => ({
  title: `Episode ${n} - ${title}`,
  url: `https://www.crunchyroll.com/watch/X${n}`,
  site: 'Crunchyroll',
  thumbnail: `https://img/${n}.jpg`,
})

describe('parseStreamingEpisodes', () => {
  it('lê número e título e ignora o que não segue o padrão', () => {
    const map = parseStreamingEpisodes([CR(2, 'That Day'), CR(1, 'To You'), { title: 'Trailer', url: 'u', site: 's', thumbnail: null }])
    expect([...map.keys()]).toEqual([2, 1])
    expect(map.get(1)).toEqual({ number: 1, title: 'To You', url: 'https://www.crunchyroll.com/watch/X1', site: 'Crunchyroll', thumbnail: 'https://img/1.jpg' })
  })

  it('aceita "Episódio" e títulos com hífen', () => {
    const map = parseStreamingEpisodes([{ title: 'Episódio 3 - A - B', url: 'https://x/3', site: 's', thumbnail: null }])
    expect(map.get(3)?.title).toBe('A - B')
  })

  it('descarta link que não é http e troca http por https', () => {
    const map = parseStreamingEpisodes([
      { title: 'Episode 1 - A', url: 'javascript:alert(1)', site: 's', thumbnail: null },
      { title: 'Episode 2 - B', url: 'http://www.crunchyroll.com/watch/2', site: 's', thumbnail: null },
    ])
    expect(map.has(1)).toBe(false)
    expect(map.get(2)?.url).toBe('https://www.crunchyroll.com/watch/2')
  })
})

describe('buildAniListEpisodes', () => {
  const official = parseStreamingEpisodes([CR(1, 'To You'), CR(2, 'That Day')])
  const aired = [{ episode: 1, airingAt: 1365206400 }]

  it('monta 1..N com títulos oficiais, datas e miniaturas', () => {
    const page = buildAniListEpisodes({ total: 3, nextAiring: null, official, aired }, 1)
    expect(page.hasNextPage).toBe(false)
    expect(page.episodes).toEqual([
      { number: 1, title: 'To You', altTitle: null, aired: '2013-04-06T00:00:00.000Z', filler: false, recap: false, thumbnail: 'https://img/1.jpg' },
      { number: 2, title: 'That Day', altTitle: null, aired: null, filler: false, recap: false, thumbnail: 'https://img/2.jpg' },
      { number: 3, title: null, altTitle: null, aired: null, filler: false, recap: false, thumbnail: null },
    ])
  })

  it('sem total usa o último episódio já exibido e pagina de 100 em 100', () => {
    const p1 = buildAniListEpisodes({ total: null, nextAiring: { episode: 151, airingAt: 0, timeUntilAiring: 0 }, official: new Map(), aired: [] }, 1)
    expect(p1.episodes).toHaveLength(100)
    expect(p1.hasNextPage).toBe(true)
    const p2 = buildAniListEpisodes({ total: null, nextAiring: { episode: 151, airingAt: 0, timeUntilAiring: 0 }, official: new Map(), aired: [] }, 2)
    expect(p2.episodes.map((e) => e.number)).toEqual(Array.from({ length: 50 }, (_, i) => 101 + i))
    expect(p2.hasNextPage).toBe(false)
  })

  it('sem nenhuma informação devolve lista vazia', () => {
    expect(buildAniListEpisodes({ total: null, nextAiring: null, official: new Map(), aired: [] }, 1)).toEqual({ episodes: [], hasNextPage: false })
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearKitsuCache, getKitsuEpisodes, kitsuAnime, KitsuError } from './kitsu'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/vnd.api+json' } })

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  clearKitsuCache()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

// o Kitsu só preenche relationships.item.data quando o pedido traz include=item
const MAPPING = { data: [{ relationships: { item: { data: { type: 'anime', id: '7442' } } } }] }
const MAPPING_SEM_INCLUDE = { data: [{ relationships: { item: { links: { related: 'https://kitsu.io/x' } } } }] }
const EPISODES = {
  links: { next: 'https://kitsu.io/api/edge/anime/7442/episodes?page[offset]=20' },
  data: [
    {
      attributes: {
        number: 1,
        canonicalTitle: 'To You Two Thousand Years Later',
        titles: { en_jp: 'Ni Sen-Nen-Go no Kimi e', en_us: 'To You Two Thousand Years Later' },
        airdate: '2013-04-06',
        thumbnail: { original: 'https://media.kitsu.app/1.jpg' },
      },
    },
    { attributes: { number: 2, canonicalTitle: null, titles: {}, airdate: null, thumbnail: null } },
  ],
}

describe('kitsu', () => {
  it('acha o anime pelo número do MAL e lê os episódios', async () => {
    fetchMock.mockImplementation(async (url: string) => (url.includes('/mappings') ? json(MAPPING) : json(EPISODES)))
    const page = await getKitsuEpisodes(16498, 2)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://kitsu.io/api/edge/mappings?filter%5BexternalSite%5D=myanimelist%2Fanime&filter%5BexternalId%5D=16498&include=item&fields%5Banime%5D=episodeCount',
    )
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://kitsu.io/api/edge/anime/7442/episodes?page%5Blimit%5D=20&page%5Boffset%5D=20&sort=number',
    )
    expect(page).toEqual({
      hasNextPage: true,
      episodes: [
        { number: 1, title: 'To You Two Thousand Years Later', altTitle: 'Ni Sen-Nen-Go no Kimi e', aired: '2013-04-06', filler: false, recap: false, thumbnail: 'https://media.kitsu.app/1.jpg' },
        { number: 2, title: null, altTitle: null, aired: null, filler: false, recap: false, thumbnail: null },
      ],
    })
  })

  it('só confia no mapeamento quando ele traz o anime', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/mappings') ? json(url.includes('include=item') ? MAPPING : MAPPING_SEM_INCLUDE) : json(EPISODES),
    )
    expect((await getKitsuEpisodes(16498, 1)).episodes).toHaveLength(2)
  })

  it('reaproveita o mapeamento', async () => {
    fetchMock.mockImplementation(async (url: string) => (url.includes('/mappings') ? json(MAPPING) : json(EPISODES)))
    await getKitsuEpisodes(16498, 1)
    await getKitsuEpisodes(16498, 2)
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('/mappings'))).toHaveLength(1)
  })

  it('anime que o Kitsu não conhece devolve lista vazia', async () => {
    fetchMock.mockResolvedValue(json({ data: [] }))
    expect(await getKitsuEpisodes(1, 1)).toEqual({ episodes: [], hasNextPage: false })
  })

  it('falha vira KitsuError', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(getKitsuEpisodes(1, 1)).rejects.toBeInstanceOf(KitsuError)
  })
})

describe('kitsuAnime', () => {
  it('traz os nomes sem repetir, os episódios e a temporada anterior', async () => {
    fetchMock.mockResolvedValue(
      json({
        data: {
          attributes: {
            canonicalTitle: 'Jujutsu Kaisen Season 2',
            titles: { en: 'Jujutsu Kaisen Season 2', en_jp: 'Jujutsu Kaisen 2nd Season', ja_jp: '呪術廻戦' },
            episodeCount: 23,
            subtype: 'TV',
          },
        },
        included: [
          { type: 'mediaRelationships', attributes: { role: 'sequel' }, relationships: { destination: { data: { type: 'anime', id: '9' } } } },
          { type: 'mediaRelationships', attributes: { role: 'prequel' }, relationships: { destination: { data: { type: 'anime', id: '42765' } } } },
        ],
      }),
    )
    expect(await kitsuAnime('45857')).toEqual({
      id: '45857',
      titles: ['Jujutsu Kaisen Season 2', 'Jujutsu Kaisen 2nd Season'],
      episodes: 23,
      tv: true,
      prequel: '42765',
    })
    expect(String(fetchMock.mock.calls[0][0])).toContain('/anime/45857?include=mediaRelationships.destination')
  })

  it('filme sem nada antes', async () => {
    fetchMock.mockResolvedValue(json({ data: { attributes: { canonicalTitle: 'Kimi no Na wa.', titles: {}, episodeCount: 1, subtype: 'movie' } } }))
    expect(await kitsuAnime('11614')).toEqual({ id: '11614', titles: ['Kimi no Na wa.'], episodes: 1, tv: false, prequel: null })
  })
})

it('temporada lançada na internet (ONA, como os donghuas) conta como temporada', async () => {
  fetchMock.mockResolvedValue(json({ data: { attributes: { canonicalTitle: 'Douluo Dalu', titles: {}, episodeCount: 26, subtype: 'ONA' } } }))
  expect((await kitsuAnime('41004')).tv).toBe(true)
})

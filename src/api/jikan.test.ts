import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearJikanCache, getMalAnime, getMalEpisodes, JikanError, malUrl } from './jikan'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  clearJikanCache()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const ANIME = {
  data: { mal_id: 5114, url: 'https://myanimelist.net/anime/5114/x', score: 9.1, scored_by: 2200000, rank: 1, members: 3400000 },
}
const EPISODES = {
  pagination: { has_next_page: true, last_visible_page: 1 },
  data: [
    { mal_id: 1, title: 'Fullmetal Alchemist', title_romanji: 'Hagane no Renkinjutsushi', aired: '2009-04-05T00:00:00+00:00', filler: false, recap: false },
    { mal_id: 2, title: 'The First Day', title_romanji: null, aired: null, filler: true, recap: true },
  ],
}

describe('jikan', () => {
  it('lê a nota do MAL', async () => {
    fetchMock.mockResolvedValue(json(ANIME))
    expect(await getMalAnime(5114)).toEqual({
      malId: 5114,
      url: 'https://myanimelist.net/anime/5114/x',
      score: 9.1,
      scoredBy: 2200000,
      rank: 1,
      members: 3400000,
    })
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.jikan.moe/v4/anime/5114')
  })

  it('lê episódios e paginação', async () => {
    fetchMock.mockResolvedValue(json(EPISODES))
    const page = await getMalEpisodes(5114, 2)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.jikan.moe/v4/anime/5114/episodes?page=2')
    expect(page).toEqual({
      hasNextPage: true,
      episodes: [
        { number: 1, title: 'Fullmetal Alchemist', altTitle: 'Hagane no Renkinjutsushi', aired: '2009-04-05T00:00:00+00:00', filler: false, recap: false, thumbnail: null },
        { number: 2, title: 'The First Day', altTitle: null, aired: null, filler: true, recap: true, thumbnail: null },
      ],
    })
  })

  it('usa o cache para o mesmo pedido', async () => {
    fetchMock.mockImplementation(async () => json(ANIME))
    await getMalAnime(5114)
    await getMalAnime(5114)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('espaça os pedidos em pelo menos 400 ms', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(async () => json(ANIME))
    const a = getMalAnime(1)
    const b = getMalAnime(2)
    await vi.advanceTimersByTimeAsync(10)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(399)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await Promise.all([a, b])
  })

  it('429, rede e erro viram JikanError e não ficam no cache', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'rate' }, 429))
    await expect(getMalAnime(7)).rejects.toBeInstanceOf(JikanError)
    // force: sem a pausa que vem depois de uma falha, para testar cada caso
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(getMalEpisodes(7, 1, { force: true })).rejects.toBeInstanceOf(JikanError)
    fetchMock.mockResolvedValueOnce(json({}, 500))
    await expect(getMalAnime(8, { force: true })).rejects.toBeInstanceOf(JikanError)
    fetchMock.mockResolvedValueOnce(json(ANIME))
    expect((await getMalAnime(7, { force: true })).malId).toBe(5114)
  })

  it('depois de uma falha de rede desiste na hora por um tempo', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(getMalAnime(1)).rejects.toBeInstanceOf(JikanError)
    fetchMock.mockResolvedValue(json(ANIME))
    await expect(getMalEpisodes(1, 1)).rejects.toBeInstanceOf(JikanError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // "Tentar de novo" ignora a pausa
    expect((await getMalAnime(1, { force: true })).malId).toBe(5114)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('pedidos que já estavam na fila também desistem depois da falha', async () => {
    vi.useFakeTimers()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetchMock.mockResolvedValue(json(ANIME))
    const a = getMalAnime(1)
    const b = getMalEpisodes(1, 1)
    const results = Promise.allSettled([a, b])
    await vi.advanceTimersByTimeAsync(1000)
    const [ra, rb] = await results
    expect(ra.status).toBe('rejected')
    expect(rb.status).toBe('rejected')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('um anime que o MAL não tem (404) não pausa os outros', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'not found' }, 404))
    await expect(getMalAnime(1)).rejects.toBeInstanceOf(JikanError)
    fetchMock.mockResolvedValue(json(ANIME))
    expect((await getMalAnime(2)).malId).toBe(5114)
  })

  it('pedidos demais (429) pausam só um minuto', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(json({ message: 'rate' }, 429))
    await expect(getMalAnime(1)).rejects.toBeInstanceOf(JikanError)
    await expect(getMalAnime(2)).rejects.toBeInstanceOf(JikanError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_001)
    fetchMock.mockResolvedValue(json(ANIME))
    const p = getMalAnime(1)
    await vi.advanceTimersByTimeAsync(500)
    expect((await p).malId).toBe(5114)
  })

  it('a pausa acaba depois de 10 minutos', async () => {
    vi.useFakeTimers()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(getMalAnime(1)).rejects.toBeInstanceOf(JikanError)
    vi.advanceTimersByTime(10 * 60_000 + 1)
    fetchMock.mockResolvedValue(json(ANIME))
    const p = getMalAnime(1)
    await vi.advanceTimersByTimeAsync(500)
    expect((await p).malId).toBe(5114)
  })

  it('monta o link do MAL', () => {
    expect(malUrl(52991)).toBe('https://myanimelist.net/anime/52991')
  })
})

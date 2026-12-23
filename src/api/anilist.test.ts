import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AniListError, clearCache, browseAnime, getAiringSchedule, getAnime } from './anilist'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  clearCache()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('cache', () => {
  it('duas chamadas iguais fazem uma só requisição', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ data: { Media: { id: 1 } } }))
    await getAnime(1)
    const second = await getAnime(1)
    expect(second.id).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('erros', () => {
  it('429 vira rate-limit', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ errors: [{ message: 'Too Many' }] }, 429))
    await expect(getAnime(2)).rejects.toMatchObject({ kind: 'rate-limit' })
  })
  it('falha de rede vira network', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await getAnime(3).catch((e) => e)
    expect(err).toBeInstanceOf(AniListError)
    expect(err.kind).toBe('network')
  })
  it('sem resposta desiste depois de 15 s, em vez de esperar para sempre', async () => {
    vi.useFakeTimers()
    try {
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
        const c = new AbortController()
        setTimeout(() => c.abort(), ms)
        return c.signal
      })
      fetchMock.mockImplementation(
        (_url, init: RequestInit) =>
          new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('', 'TimeoutError')))),
      )
      const err = getAnime(30).catch((e) => e)
      await vi.advanceTimersByTimeAsync(15_000)
      expect(timeout).toHaveBeenCalled()
      expect((await err).kind).toBe('network')
      timeout.mockRestore()
    } finally {
      vi.useRealTimers()
    }
  })
  it('errors no corpo vira server', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: null, errors: [{ message: 'x' }] }))
    await expect(getAnime(4)).rejects.toMatchObject({ kind: 'server' })
  })
  it('404 é anime que não existe', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { Media: null }, errors: [{ message: 'Not Found.' }] }), { status: 404 }))
    await expect(getAnime(999)).rejects.toMatchObject({ name: 'NotFoundError', message: 'Anime não encontrado.' })
  })
  it('erro não fica no cache', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    await getAnime(5).catch(() => {})
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { Media: { id: 5 } } }))
    expect((await getAnime(5)).id).toBe(5)
  })
})

describe('getAiringSchedule', () => {
  it('lista vazia não chama a rede', async () => {
    expect(await getAiringSchedule([], 0, 1)).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('browseAnime', () => {
  const page = (media: unknown[], hasNextPage: boolean, total: number) =>
    jsonResponse({ data: { Page: { pageInfo: { hasNextPage, total }, media } } })

  it('envia só os filtros preenchidos e usa SEARCH_MATCH na busca sem ordem', async () => {
    fetchMock.mockResolvedValue(page([], false, 0))
    await browseAnime({ search: ' frieren ', genre: '' }, 1)
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.variables).toEqual({ page: 1, search: 'frieren', sort: 'SEARCH_MATCH' })
  })

  it('manda página, formato, situação, ano e ordem e devolve a paginação', async () => {
    fetchMock.mockResolvedValue(page([{ id: 1 }], true, 4210))
    const res = await browseAnime(
      { genre: 'Drama', year: 2009, format: 'TV', status: 'FINISHED', sort: 'SCORE_DESC' },
      3,
    )
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.variables).toEqual({
      page: 3,
      genre: 'Drama',
      year: 2009,
      format: 'TV',
      status: 'FINISHED',
      sort: 'SCORE_DESC',
    })
    expect(body.query).toContain('perPage: 30')
    expect(body.query).toContain('idMal')
    expect(res).toEqual({ media: [{ id: 1 }], hasNextPage: true, total: 4210 })
  })

  it('sem busca e sem ordem usa popularidade', async () => {
    fetchMock.mockResolvedValue(page([], false, 0))
    await browseAnime({}, 1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).variables.sort).toBe('POPULARITY_DESC')
  })
})

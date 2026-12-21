import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AniListError, clearCache, getAiringSchedule, getAnime, searchAnime } from './anilist'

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
  it('errors no corpo vira server', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: null, errors: [{ message: 'x' }] }))
    await expect(getAnime(4)).rejects.toMatchObject({ kind: 'server' })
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

describe('searchAnime', () => {
  it('envia só as variáveis preenchidas', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: { Page: { media: [] } } }))
    await searchAnime({ search: 'frieren', genre: '' })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.variables.search).toBe('frieren')
    expect(body.variables.sort).toBe('SEARCH_MATCH')
    expect('genre' in body.variables).toBe(false)
  })
})

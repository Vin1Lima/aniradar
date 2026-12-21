import { describe, expect, it } from 'vitest'
import type { FeedItem } from './feed'
import { bestRelease, feedUrlFor, findEpisode, parseEpisode } from './match'

const item = (title: string, extra: Partial<FeedItem> = {}): FeedItem => ({
  id: title,
  title,
  magnet: `magnet:?xt=urn:btih:${'a'.repeat(40)}`,
  ...extra,
})

describe('feedUrlFor', () => {
  it('troca {q} pelo nome codificado', () => {
    expect(feedUrlFor('https://x.org/?page=rss&q={q}&c=1_2', 'Sousou no Frieren')).toBe(
      'https://x.org/?page=rss&q=Sousou%20no%20Frieren&c=1_2',
    )
  })
  it('sem {q} devolve o endereço igual', () => {
    expect(feedUrlFor('https://x.org/rss', 'Frieren')).toBe('https://x.org/rss')
  })
})

describe('parseEpisode', () => {
  it.each([
    [' - 05 ', 5],
    [' - 05v2 ', 5],
    [' 12 ', 12],
    [' s01e07 ', 7],
    [' episode 3 ', 3],
    [' ep09 ', 9],
  ])('%s → %i', (rest, n) => {
    expect(parseEpisode(rest)?.episode).toBe(n)
  })
  it('ignora pacotes e intervalos', () => {
    expect(parseEpisode(' - 01 ~ 28 ')).toBeNull()
    expect(parseEpisode(' 01-12 ')).toBeNull()
    expect(parseEpisode(' batch ')).toBeNull()
  })
  it('não confunde resolução com episódio', () => {
    expect(parseEpisode(' 1080p ')).toBeNull()
  })
  it('lê a temporada', () => {
    expect(parseEpisode(' s2 - 01 ')).toEqual({ season: 2, episode: 1 })
  })
})

describe('findEpisode', () => {
  const items = [
    item('[SubsPlease] Sousou no Frieren - 05 (1080p) [ABCD1234].mkv'),
    item('[SubsPlease] Sousou no Frieren - 06 (1080p) [ABCD1235].mkv'),
    item('[Grupo] Sousou no Frieren S2 - 05 (1080p)'),
    item('[Grupo] Sousou no Frieren - 01 ~ 28 (Batch)'),
    item('[Erai-raws] Mob Psycho 100 - 05 [720p]'),
    item('Frieren Beyond Journeys End S01E05 1080p WEB'),
  ]

  it('acha o episódio pelo nome romaji', () => {
    expect(findEpisode(items, ['Sousou no Frieren'], 5).map((i) => i.title)).toEqual([
      '[SubsPlease] Sousou no Frieren - 05 (1080p) [ABCD1234].mkv',
    ])
  })
  it('acha pelo nome em inglês, com pontuação diferente', () => {
    expect(findEpisode(items, ["Frieren: Beyond Journey's End"], 5)).toHaveLength(1)
    expect(findEpisode(items, ['Frieren Beyond Journeys End'], 5)).toHaveLength(1)
  })
  it('nome com número não vira intervalo', () => {
    expect(findEpisode(items, ['Mob Psycho 100'], 5)).toHaveLength(1)
  })
  it('a 2ª temporada só casa com nome que diz a temporada', () => {
    expect(findEpisode([items[2]], ['Sousou no Frieren'], 5)).toHaveLength(0)
  })
  it('nomes curtos demais são ignorados', () => {
    expect(findEpisode(items, ['So'], 5)).toHaveLength(0)
  })
})

describe('bestRelease', () => {
  it('fica com o de mais seeds; empate, o mais novo', () => {
    const a = item('a', { seeders: 10, date: '2026-01-01T00:00:00Z' })
    const b = item('b', { seeders: 50 })
    const c = item('c', { seeders: 50, date: '2026-02-01T00:00:00Z' })
    expect(bestRelease([a, b, c])).toBe(c)
    expect(bestRelease([])).toBeNull()
  })
})

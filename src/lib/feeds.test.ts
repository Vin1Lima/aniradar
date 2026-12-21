import { beforeEach, describe, expect, it } from 'vitest'
import { addFeed, DEFAULT_FEED_KEY, FEEDS_KEY, getDefaultFeed, loadFeeds, removeFeed, setDefaultFeed } from './feeds'

beforeEach(() => localStorage.clear())

describe('feeds salvos', () => {
  it('começa vazio e tolera dado estragado', () => {
    expect(loadFeeds(localStorage)).toEqual([])
    localStorage.setItem(FEEDS_KEY, '{nada')
    expect(loadFeeds(localStorage)).toEqual([])
    localStorage.setItem(FEEDS_KEY, JSON.stringify([{ url: 'https://a', title: 'A' }, { url: 5 }, null]))
    expect(loadFeeds(localStorage)).toEqual([{ url: 'https://a', title: 'A' }])
  })

  it('adiciona sem duplicar e atualiza o título', () => {
    addFeed(localStorage, { url: 'https://a', title: 'A' })
    addFeed(localStorage, { url: 'https://b', title: 'B' })
    expect(addFeed(localStorage, { url: 'https://a', title: 'A2' })).toEqual([
      { url: 'https://b', title: 'B' },
      { url: 'https://a', title: 'A2' },
    ])
    expect(loadFeeds(localStorage)).toHaveLength(2)
  })

  it('remove', () => {
    addFeed(localStorage, { url: 'https://a', title: 'A' })
    expect(removeFeed(localStorage, 'https://a')).toEqual([])
    expect(loadFeeds(localStorage)).toEqual([])
  })
})

describe('feed padrão', () => {
  it('guarda, lê e limpa', () => {
    expect(getDefaultFeed(localStorage)).toBeNull()
    setDefaultFeed(localStorage, 'https://a/rss')
    expect(localStorage.getItem(DEFAULT_FEED_KEY)).toBe('https://a/rss')
    expect(getDefaultFeed(localStorage)).toBe('https://a/rss')
    setDefaultFeed(localStorage, null)
    expect(getDefaultFeed(localStorage)).toBeNull()
  })

  it('remover o feed salvo que é o padrão limpa o padrão', () => {
    addFeed(localStorage, { url: 'https://a/rss', title: 'A' })
    setDefaultFeed(localStorage, 'https://a/rss')
    removeFeed(localStorage, 'https://a/rss')
    expect(getDefaultFeed(localStorage)).toBeNull()
  })
})

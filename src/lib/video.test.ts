import { describe, expect, it } from 'vitest'
import type { ExternalLink } from '../api/types'
import { getVideoSources, youtubeEmbed } from './video'

const NC = 'https://www.youtube-nocookie.com/embed'

describe('youtubeEmbed', () => {
  it('playlist', () => {
    expect(youtubeEmbed('https://www.youtube.com/playlist?list=PLabc_-1')).toEqual({
      embedUrl: `${NC}/videoseries?list=PLabc_-1`,
      watchUrl: 'https://www.youtube.com/playlist?list=PLabc_-1',
    })
  })
  it('playlist sem esquema', () => {
    expect(youtubeEmbed('youtube.com/playlist?list=PLx')?.embedUrl).toBe(`${NC}/videoseries?list=PLx`)
  })
  it('youtu.be', () => {
    expect(youtubeEmbed('https://youtu.be/dQw4w9WgXcQ')).toEqual({
      embedUrl: `${NC}/dQw4w9WgXcQ`,
      watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    })
  })
  it('watch no celular com parâmetros extras', () => {
    expect(youtubeEmbed('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10')?.embedUrl).toBe(`${NC}/dQw4w9WgXcQ`)
  })
  it('canais não são incorporáveis', () => {
    expect(youtubeEmbed('https://www.youtube.com/@AniOneAsia')).toBeNull()
    expect(youtubeEmbed('https://www.youtube.com/c/AniOneAsia')).toBeNull()
    expect(youtubeEmbed('https://www.youtube.com/channel/UC123')).toBeNull()
  })
  it('outro domínio ou id inválido', () => {
    expect(youtubeEmbed('https://evil.com/playlist?list=PLx')).toBeNull()
    expect(youtubeEmbed('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(youtubeEmbed('https://www.youtube.com/playlist?list=PL"><script>')).toBeNull()
    expect(youtubeEmbed('não é url')).toBeNull()
  })
})

const link = (url: string, over: Partial<ExternalLink> = {}): ExternalLink => ({
  site: 'YouTube', url, type: 'STREAMING', language: null, icon: null, color: null, ...over,
})

describe('getVideoSources', () => {
  it('trailer primeiro, depois playlists, sem duplicados, ignorando canal e não-streaming', () => {
    const sources = getVideoSources({
      trailer: { id: 'abcDEF12345', site: 'youtube', thumbnail: null },
      externalLinks: [
        link('https://www.youtube.com/playlist?list=PL1', { language: 'English' }),
        link('https://youtube.com/playlist?list=PL1'),
        link('https://www.youtube.com/@AniOneAsia'),
        link('https://www.youtube.com/playlist?list=PL2', { type: 'SOCIAL' }),
        link('https://www.crunchyroll.com/series/x', { site: 'Crunchyroll' }),
        link('https://www.youtube.com/playlist?list=PL3'),
      ],
    })
    expect(sources.map((s) => [s.kind, s.label, s.embedUrl])).toEqual([
      ['trailer', 'Trailer', `${NC}/abcDEF12345`],
      ['episodes', 'Episódios (YouTube · English)', `${NC}/videoseries?list=PL1`],
      ['episodes', 'Episódios (YouTube)', `${NC}/videoseries?list=PL3`],
    ])
  })
  it('trailer do Dailymotion', () => {
    const [s] = getVideoSources({ trailer: { id: 'x8abc12', site: 'dailymotion', thumbnail: null }, externalLinks: [] })
    expect(s.embedUrl).toBe('https://www.dailymotion.com/embed/video/x8abc12')
    expect(s.watchUrl).toBe('https://www.dailymotion.com/video/x8abc12')
  })
  it('trailer com id ou site nulo é ignorado', () => {
    expect(getVideoSources({ trailer: { id: null, site: 'youtube', thumbnail: null }, externalLinks: [] })).toEqual([])
    expect(getVideoSources({ trailer: { id: 'abc', site: null, thumbnail: null }, externalLinks: [] })).toEqual([])
  })
  it('sem nada retorna lista vazia', () => {
    expect(getVideoSources({ trailer: null, externalLinks: [] })).toEqual([])
  })
})

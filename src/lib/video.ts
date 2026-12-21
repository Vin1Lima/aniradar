import type { Media } from '../api/types'

export interface VideoSource {
  key: string
  label: string
  embedUrl: string
  watchUrl: string
  kind: 'trailer' | 'episodes'
}

const NOCOOKIE = 'https://www.youtube-nocookie.com/embed'
const SAFE_ID = /^[A-Za-z0-9_-]+$/
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'])

function parseUrl(raw: string): URL | null {
  const text = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    return new URL(text)
  } catch {
    return null
  }
}

function videoEmbed(id: string | null) {
  if (!id || !SAFE_ID.test(id)) return null
  return { embedUrl: `${NOCOOKIE}/${id}`, watchUrl: `https://www.youtube.com/watch?v=${id}` }
}

export function youtubeEmbed(url: string): { embedUrl: string; watchUrl: string } | null {
  const u = parseUrl(url.trim())
  if (!u) return null
  const host = u.hostname.toLowerCase()

  if (host === 'youtu.be') return videoEmbed(u.pathname.slice(1).split('/')[0])
  if (!YT_HOSTS.has(host)) return null

  if (u.pathname === '/playlist') {
    const list = u.searchParams.get('list')
    if (!list || !SAFE_ID.test(list)) return null
    return {
      embedUrl: `${NOCOOKIE}/videoseries?list=${list}`,
      watchUrl: `https://www.youtube.com/playlist?list=${list}`,
    }
  }
  if (u.pathname === '/watch') return videoEmbed(u.searchParams.get('v'))
  const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)
  if (m) return videoEmbed(m[1])
  return null // canais (@nome, /c/, /channel/) e outras páginas
}

function trailerSource(trailer: Media['trailer']): VideoSource | null {
  if (!trailer?.id || !trailer.site || !SAFE_ID.test(trailer.id)) return null
  const site = trailer.site.toLowerCase()
  if (site === 'youtube') {
    const e = videoEmbed(trailer.id)
    return e && { key: 'trailer', label: 'Trailer', kind: 'trailer', ...e }
  }
  if (site === 'dailymotion') {
    return {
      key: 'trailer',
      label: 'Trailer',
      kind: 'trailer',
      embedUrl: `https://www.dailymotion.com/embed/video/${trailer.id}`,
      watchUrl: `https://www.dailymotion.com/video/${trailer.id}`,
    }
  }
  return null
}

export function getVideoSources(media: Pick<Media, 'trailer' | 'externalLinks'>): VideoSource[] {
  const sources: VideoSource[] = []
  const seen = new Set<string>()
  const add = (s: VideoSource | null) => {
    if (s && !seen.has(s.embedUrl)) {
      seen.add(s.embedUrl)
      sources.push(s)
    }
  }

  add(trailerSource(media.trailer))
  for (const l of media.externalLinks) {
    if (l.type !== 'STREAMING') continue
    const e = youtubeEmbed(l.url)
    if (!e) continue
    add({
      key: e.embedUrl,
      label: `Episódios (YouTube${l.language ? ` · ${l.language}` : ''})`,
      kind: 'episodes',
      ...e,
    })
  }
  return sources
}

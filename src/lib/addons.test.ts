import { beforeEach, describe, expect, it, vi } from 'vitest'

const helper = vi.hoisted(() => ({
  helperOnline: vi.fn<() => Promise<boolean>>(),
  fetchFeedText: vi.fn<(url: string) => Promise<string>>(),
}))
vi.mock('./helper', () => helper)

import {
  ANIME_FIRE,
  addAddon,
  addonServes,
  AddonLimitError,
  ERAI_ADDON,
  fetchManifest,
  fetchStreams,
  imdbStreamPath,
  loadAddons,
  normalizeManifestUrl,
  parseManifest,
  parseStreams,
  removeAddon,
  streamPath,
  withBuiltInAddons,
} from './addons'

const HASH = '091b1b30d24c4d41759da1b0e24ddfffc89925c4'
const TORRENTIO = {
  id: 'com.stremio.torrentio.addon',
  name: 'Torrentio',
  resources: [{ name: 'stream', types: ['movie', 'series', 'anime'], idPrefixes: ['tt', 'kitsu'] }],
  types: ['movie', 'series', 'anime', 'other'],
  catalogs: [],
}

beforeEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  helper.helperOnline.mockReset().mockResolvedValue(false)
  helper.fetchFeedText.mockReset()
})

describe('normalizeManifestUrl', () => {
  it('aceita stremio:// e endereço sem /manifest.json', () => {
    expect(normalizeManifestUrl('stremio://torrentio.strem.fun/manifest.json')).toBe(
      'https://torrentio.strem.fun/manifest.json',
    )
    expect(normalizeManifestUrl('https://torrentio.strem.fun/providers=nyaasi/')).toBe(
      'https://torrentio.strem.fun/providers=nyaasi/manifest.json',
    )
  })
  it('recusa o que não é endereço', () => {
    expect(() => normalizeManifestUrl('torrentio')).toThrow(/manifest\.json/)
  })
})

describe('parseManifest', () => {
  it('aceita add-on de streams com kitsu', () => {
    expect(parseManifest(TORRENTIO, 'https://t.fun/x/manifest.json')).toEqual({
      id: 'com.stremio.torrentio.addon',
      name: 'Torrentio',
      manifestUrl: 'https://t.fun/x/manifest.json',
      base: 'https://t.fun/x',
      idPrefixes: ['tt', 'kitsu'],
    })
  })
  it('aceita resources em texto e sem idPrefixes', () => {
    expect(parseManifest({ id: 'a', name: 'A', resources: ['stream'], types: ['series'] }, 'https://a/manifest.json').name).toBe('A')
  })
  it('recusa add-on só de legendas', () => {
    expect(() => parseManifest({ id: 'os', name: 'OpenSubtitles', resources: ['subtitles'], types: ['series'] }, 'u')).toThrow(
      /não entrega vídeos/,
    )
  })
  it('aceita add-on só de filmes e séries (IMDb)', () => {
    const a = parseManifest({ id: 'x', name: 'Filmes', resources: ['stream'], types: ['movie'], idPrefixes: ['tt'] }, 'u')
    expect(a.idPrefixes).toEqual(['tt'])
    expect(addonServes(a, 'tt')).toBe(true)
    expect(addonServes(a, 'kitsu')).toBe(false)
  })
  it('recusa add-on que não usa Kitsu nem IMDb', () => {
    expect(() =>
      parseManifest({ id: 'x', name: 'Outro', resources: ['stream'], types: ['movie'], idPrefixes: ['tmdb'] }, 'u'),
    ).toThrow(/Kitsu nem pelo IMDb/)
  })
  it('add-on salvo sem idPrefixes é perguntado sobre tudo', () => {
    const a = { id: 'a', name: 'A', manifestUrl: 'u', base: 'b' }
    expect(addonServes(a, 'tt')).toBe(true)
    expect(addonServes(a, 'kitsu')).toBe(true)
  })
})

describe('fetchManifest', () => {
  it('busca direto', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(TORRENTIO))))
    expect((await fetchManifest('https://torrentio.strem.fun/manifest.json')).name).toBe('Torrentio')
  })
  it('se o site bloquear, usa o ajudante', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('cors'))))
    helper.helperOnline.mockResolvedValue(true)
    helper.fetchFeedText.mockResolvedValue(JSON.stringify(TORRENTIO))
    expect((await fetchManifest('https://torrentio.strem.fun/manifest.json')).name).toBe('Torrentio')
    expect(helper.fetchFeedText).toHaveBeenCalledWith('https://torrentio.strem.fun/manifest.json')
  })
  it('erro de rede vira mensagem clara', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('x'))))
    await expect(fetchManifest('https://nada.test/manifest.json')).rejects.toThrow('Não consegui abrir esse endereço.')
  })
})

it('streamPath monta o id do Kitsu', () => {
  expect(streamPath('series', '46474', 2)).toBe('series/kitsu:46474:2')
  expect(streamPath('movie', '7', null)).toBe('movie/kitsu:7')
  expect(imdbStreamPath('tt0111161')).toBe('movie/tt0111161')
  expect(imdbStreamPath('tt0903747', 1, 3)).toBe('series/tt0903747:1:3')
})

describe('parseStreams', () => {
  it('lê o formato do Torrentio', () => {
    const [s] = parseStreams(
      {
        streams: [
          {
            name: 'Torrentio\n4k',
            title: '[Grupo] Frieren S1 [2160p]\n[Grupo] Frieren - 02.mkv\n👤 71 💾 1.5 GB ⚙️ NyaaSi\nMulti Subs',
            infoHash: HASH,
            fileIdx: 1,
            behaviorHints: { filename: '[Grupo] Frieren - 02.mkv' },
            sources: ['tracker:udp://t.example:80/announce', 'dht:' + HASH],
          },
        ],
      },
      'Torrentio',
    )
    expect(s).toMatchObject({
      addon: 'Torrentio',
      title: '[Grupo] Frieren S1 [2160p]',
      details: ['[Grupo] Frieren - 02.mkv', '👤 71 💾 1.5 GB ⚙️ NyaaSi', 'Multi Subs'],
      seeders: 71,
      size: Math.round(1.5 * 1024 ** 3),
      fileIdx: 1,
    })
    expect(s.magnet).toContain(`urn:btih:${HASH}`)
    expect(s.magnet).toContain('&tr=udp%3A%2F%2Ft.example%3A80%2Fannounce')
  })
  it('aceita vídeo direto e ignora o resto', () => {
    expect(
      parseStreams(
        { streams: [{ name: 'RD', title: 'Ep 2 1080p', url: 'https://cdn.test/ep2.mkv' }, { title: 'yt', ytId: 'x' }, null] },
        'Debrid',
      ),
    ).toEqual([{ addon: 'Debrid', title: 'Ep 2 1080p', details: [], url: 'https://cdn.test/ep2.mkv' }])
    expect(parseStreams({}, 'x')).toEqual([])
  })
})

it('salva e remove add-ons', () => {
  const a = parseManifest(TORRENTIO, 'https://t.fun/manifest.json')
  expect(addAddon(localStorage, a)).toEqual([a])
  expect(addAddon(localStorage, a)).toEqual([a])
  expect(loadAddons(localStorage)).toEqual([a])
  expect(removeAddon(localStorage, a.manifestUrl)).toEqual([])
})

describe('withBuiltInAddons', () => {
  const torrentio = { id: 't', name: 'Torrentio', manifestUrl: 'https://t.test/manifest.json', base: 'https://t.test' }
  it('acrescenta a Erai-raws aos add-ons do usuário', () => {
    expect(withBuiltInAddons([torrentio])).toEqual([torrentio, ERAI_ADDON])
  })
  it('a Erai-raws adicionada à mão passa a buscar pelo MAL, sem repetir', () => {
    const manual = { id: 'community.erai-raws', name: 'Erai-raws', manifestUrl: 'http://localhost:7010/manifest.json', base: 'http://localhost:7010', idPrefixes: ['kitsu'] }
    const list = withBuiltInAddons([manual, torrentio])
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ base: 'http://localhost:7010', idPrefixes: ['mal', 'kitsu'] })
  })
  it('a Erai-raws pelo túnel (outro aparelho) vale no lugar da local e avisa quando falha', () => {
    const remote = {
      id: 'community.erai-raws',
      name: 'Erai-raws',
      manifestUrl: 'https://abc.trycloudflare.com/CHAVE/manifest.json',
      base: 'https://abc.trycloudflare.com/CHAVE',
      idPrefixes: ['kitsu', 'mal'],
    }
    const list = withBuiltInAddons([remote])
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ base: 'https://abc.trycloudflare.com/CHAVE', idPrefixes: ['mal', 'kitsu'] })
    expect(list[0].builtIn).toBeUndefined()
  })
})

it('extensões desligadas: o celular usa as fontes embutidas da pessoa, como o PC', () => {
  window.aniradar = { desktop: true, platform: 'android', helperUrl: 'http://127.0.0.1:1/k' } as never
  try {
    const list = withBuiltInAddons([ANIME_FIRE])
    expect(list).toContainEqual(ANIME_FIRE)
    expect(list.some((a) => a.id === 'vistream.extensoes')).toBe(false)
  } finally {
    delete window.aniradar
  }
})

it('com as extensões ligadas, só no celular pergunta também ao app ajudante', () => {
  window.aniradar = { desktop: true, platform: 'android', helperUrl: 'http://127.0.0.1:1/k' } as never
  try {
    expect(withBuiltInAddons([], true).at(-1)).toMatchObject({ base: 'http://127.0.0.1:1/k/ext', id: 'vistream.extensoes', builtIn: true, idPrefixes: ['kitsu'] })
    window.aniradar = { desktop: true, platform: 'windows' } as never
    expect(withBuiltInAddons([], true).some((a) => a.id === 'vistream.extensoes')).toBe(false)
  } finally {
    delete window.aniradar
  }
})

it('na TV a Erai-raws do próprio aparelho não existe; a de um túnel vale', () => {
  window.aniradar = { desktop: true, platform: 'tv' } as never
  try {
    const mine = { id: 'x', name: 'X', manifestUrl: 'https://x/manifest.json', base: 'https://x' }
    expect(withBuiltInAddons([mine])).toEqual([mine])
    expect(withBuiltInAddons([mine, ERAI_ADDON])).toEqual([mine])
    const tunnel = { ...ERAI_ADDON, base: 'https://erai.trycloudflare.com', manifestUrl: 'https://erai.trycloudflare.com/manifest.json' }
    expect(withBuiltInAddons([tunnel])).toHaveLength(1)
  } finally {
    delete window.aniradar
  }
})

describe('a qualidade do vídeo', () => {
  const direct = (name: string, title: string, filename?: string) => ({ name, title, url: 'https://cdn.test/v', behaviorHints: { filename } })

  it('vem do nome da fonte ou do arquivo quando o texto não diz (FenixFlix)', () => {
    const list = parseStreams(
      {
        streams: [
          direct('FenixFlix 4K', '🐦‍🔥 Oppenheimer\n🇧🇷 Dublado'),
          direct('FenixFlix', '🐦‍🔥 Oppenheimer\n🇧🇷 Dublado', '720p'),
          direct('FenixFlix', '🐦‍🔥 Oppenheimer\n🇧🇷 Dublado'),
        ],
      },
      'FenixFlix',
    )
    expect(list.map((s) => s.resolution)).toEqual([2160, 720, undefined])
  })

  it('o que o texto diz vale mais que o nome', () => {
    expect(parseStreams({ streams: [direct('Fonte 4K', 'Filme 1080p')] }, 'F')[0].resolution).toBeUndefined()
  })
})

describe('add-on que bloqueia por excesso de pedidos', () => {
  const addon = { id: 'b', name: 'Brazuca', manifestUrl: 'https://b.test/manifest.json', base: 'https://b.test' }
  const ask = () => fetchStreams(addon, 'movie/tt1')

  it('não insiste pelo ajudante', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Too many requests', { status: 429 })))
    helper.helperOnline.mockResolvedValue(true)
    await expect(ask()).rejects.toBeInstanceOf(AddonLimitError)
    expect(helper.fetchFeedText).not.toHaveBeenCalled()
  })

  it('reconhece o bloqueio contado pelo ajudante', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('cors'))))
    helper.helperOnline.mockResolvedValue(true)
    for (const text of ['O endereço respondeu 429.', 'O endereço respondeu com erro 429.']) {
      helper.fetchFeedText.mockRejectedValueOnce(new Error(text))
      await expect(ask()).rejects.toBeInstanceOf(AddonLimitError)
    }
    helper.fetchFeedText.mockRejectedValueOnce(new Error('O endereço respondeu 500.'))
    await expect(ask()).rejects.not.toBeInstanceOf(AddonLimitError)
  })

  it('reconhece o aviso que vem no lugar dos vídeos (FenixFlix)', async () => {
    const notice = { name: '⏳ Muitas Requisições', title: 'Muitas requisições em pouco tempo.', externalUrl: 'https://b.test/x' }
    const answer = (streams: unknown[]) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ streams }))))
    answer([notice])
    await expect(ask()).rejects.toBeInstanceOf(AddonLimitError)
    answer([notice, { title: 'Filme 1080p', url: 'https://cdn.test/v' }])
    expect(await ask()).toHaveLength(1)
    answer([])
    expect(await ask()).toEqual([])
  })

  it('ao adicionar, diz que é bloqueio e não endereço errado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })))
    await expect(fetchManifest(addon.manifestUrl)).rejects.toThrow(/pedidos demais/)
  })
})

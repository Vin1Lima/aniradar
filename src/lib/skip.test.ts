import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chapterParts, clearSkipCache, fetchParts, fitParts, nearlyOver, parseAniSkip, parseIntroDb, partAt, reachesEnd } from './skip'
import type { SkipPart } from './skip'

// respostas de verdade, encurtadas
const ANISKIP = {
  found: true,
  results: [
    { interval: { startTime: 6.576, endTime: 96.576 }, skipType: 'op', episodeLength: 1566.565 },
    { interval: { startTime: 1460, endTime: 1550 }, skipType: 'mixed-ed', episodeLength: 1561 },
    { interval: { startTime: 0, endTime: 6 }, skipType: 'recap', episodeLength: 0 },
    { interval: { startTime: 1500, endTime: 1560 }, skipType: 'ed', episodeLength: 1561 },
    { interval: { startTime: 'x', endTime: 6 }, skipType: 'op' },
    { interval: { startTime: 1, endTime: 6 }, skipType: 'outro-tipo' },
  ],
}
const INTRODB = {
  group_duration_ms: 3315000,
  intro: [{ start_ms: 5006, end_ms: 106014 }],
  recap: [{ start_ms: null, end_ms: 5000 }],
  credits: [{ start_ms: 3250962, end_ms: null }],
  preview: [{ start_ms: 1, end_ms: 2 }],
}

describe('respostas das bases', () => {
  it('lê os trechos do AniSkip', () => {
    expect(parseAniSkip(ANISKIP)).toEqual([
      { kind: 'intro', start: 6.576, end: 96.576, length: 1566.565 },
      { kind: 'credits', start: 1460, end: 1550, length: 1561, scene: true },
      { kind: 'recap', start: 0, end: 6 },
      { kind: 'credits', start: 1500, end: 1560, length: 1561 },
    ])
  })

  it('lê os trechos da TheIntroDB', () => {
    expect(parseIntroDb(INTRODB)).toEqual([
      { kind: 'intro', start: 5.006, end: 106.014, length: 3315 },
      { kind: 'recap', start: 0, end: 5, length: 3315 },
      { kind: 'credits', start: 3250.962, end: null, length: 3315 },
    ])
  })

  it('sem dados ou resposta estranha, lista vazia', () => {
    for (const v of [null, undefined, 'x', [], {}, { found: false, results: [] }, { results: 3, intro: 'x' }, { intro: [null, 3] }]) {
      expect(parseAniSkip(v)).toEqual([])
      expect(parseIntroDb(v)).toEqual([])
    }
  })
})

describe('chapterParts', () => {
  it('capítulos OP e ED viram trechos com fim no capítulo seguinte', () => {
    const chapters = [
      { title: 'Resumo', time: 0 },
      { title: 'OP', time: 60 },
      { title: 'Parte A', time: 150 },
      { title: 'Créditos', time: 1300 },
      { title: 'Prévia', time: 1390 },
    ]
    expect(chapterParts(chapters, 1420)).toEqual([
      { kind: 'recap', start: 0, end: 60 },
      { kind: 'intro', start: 60, end: 150 },
      { kind: 'credits', start: 1300, end: 1390 },
    ])
    expect(chapterParts([{ title: 'Ending 2', time: 1300 }], 1420)).toEqual([{ kind: 'credits', start: 1300, end: 1420 }])
  })

  it('"Intro" antes de "OP" é a cena inicial, não a abertura', () => {
    const cold = [{ title: 'Intro', time: 0 }, { title: 'Opening', time: 90 }, { title: 'A', time: 180 }]
    expect(chapterParts(cold, 1400)).toEqual([{ kind: 'intro', start: 90, end: 180 }])
  })

  it('a abertura com outro nome também mostra que "Intro" é a cena inicial', () => {
    for (const title of ['Opening Theme', 'Opening Credits', 'OP - Song', 'Theme Song', 'OP1', 'OP 2']) {
      const cold = [{ title: 'Intro', time: 0 }, { title, time: 100 }, { title: 'A', time: 190 }]
      expect(chapterParts(cold, 1400), title).toEqual([{ kind: 'intro', start: 100, end: 190 }])
    }
    // nome que não dá certeza: nem botão nele, nem a cena inicial tratada como abertura
    for (const title of ['Opening Scene', 'Main Theme']) {
      expect(chapterParts([{ title: 'Intro', time: 0 }, { title, time: 100 }, { title: 'A', time: 190 }], 1400), title).toEqual([])
    }
  })

  it('"Intro" sozinha é a abertura se tem tamanho de abertura', () => {
    expect(chapterParts([{ title: 'Intro', time: 30 }, { title: 'A', time: 120 }], 1400)).toEqual([{ kind: 'intro', start: 30, end: 120, scene: true }])
    expect(chapterParts([{ title: 'Intro', time: 0 }, { title: 'A', time: 300 }], 1400)).toEqual([])
    expect(chapterParts([{ title: 'Intro', time: 0 }, { title: 'A', time: 10 }], 1400)).toEqual([])
  })

  it('nomes que só contêm a palavra não contam', () => {
    expect(chapterParts([{ title: 'Operação resgate', time: 0 }, { time: 90 }, { title: 'Editora', time: 200 }], 1400)).toEqual([])
  })
})

describe('fitParts', () => {
  const intro = (over: Partial<SkipPart> = {}): SkipPart => ({ kind: 'intro', start: 10, end: 100, length: 1400, ...over })

  it('capítulo do arquivo vence a internet', () => {
    expect(fitParts([{ kind: 'intro', start: 60, end: 150 }], [intro()], 1400)).toEqual([{ kind: 'intro', start: 60, end: 150, exact: true }])
  })

  it('"Intro" é palpite: nunca pula sozinha, e a internet vence', () => {
    const guess: SkipPart[] = [{ kind: 'intro', start: 0, end: 90, scene: true }]
    expect(fitParts(guess, [], 1400)).toEqual([{ kind: 'intro', start: 0, end: 90, exact: false }])
    expect(fitParts(guess, [intro({ start: 95, end: 185 })], 1400)).toEqual([{ kind: 'intro', start: 95, end: 185, exact: true }])
  })

  it('mesma duração: exato; 40 s de diferença: só botão; 90 s: nada', () => {
    expect(fitParts([], [intro()], 1404)).toEqual([{ kind: 'intro', start: 10, end: 100, exact: true }])
    expect(fitParts([], [intro()], 1440)[0]).toMatchObject({ exact: false })
    expect(fitParts([], [intro({ length: undefined })], 1400)[0]).toMatchObject({ exact: false })
    expect(fitParts([], [intro()], 1490)).toEqual([])
  })

  it('abertura com cena da história junto nunca pula sozinha', () => {
    expect(fitParts([], [intro({ scene: true })], 1400)).toEqual([{ kind: 'intro', start: 10, end: 100, exact: false }])
  })

  it('duas medições: fica a de duração mais próxima', () => {
    const parts = [intro({ start: 1, end: 91, length: 1430 }), intro({ start: 20, end: 110, length: 1401 })]
    expect(fitParts([], parts, 1400)).toEqual([{ kind: 'intro', start: 20, end: 110, exact: true }])
  })

  it('sem fim vai até o fim do vídeo; trecho impossível sai', () => {
    expect(fitParts([], [{ kind: 'credits', start: 1300, end: null, length: 1400 }], 1400)).toEqual([
      { kind: 'credits', start: 1300, end: 1400, exact: true },
    ])
    expect(fitParts([], [intro({ start: 10, end: 12 })], 1400)).toEqual([])
    expect(fitParts([], [intro({ start: 10, end: 500 })], 1400)).toEqual([])
    expect(fitParts([], [intro({ start: 1500, end: 1600 })], 1400)).toEqual([])
    expect(fitParts([], [intro()], null)).toEqual([])
  })
})

it('os 2 últimos segundos não mostram o botão', () => {
  const parts = [{ kind: 'intro' as const, start: 10, end: 100, exact: true }]
  expect(partAt(parts, 9.9)).toBeNull()
  expect(partAt(parts, 10)).toBe(parts[0])
  expect(partAt(parts, 97.9)).toBe(parts[0])
  expect(partAt(parts, 98)).toBeNull()
})

it('créditos que chegam ao fim do vídeo', () => {
  expect(reachesEnd({ kind: 'credits', start: 1300, end: 1390, exact: true }, 1400)).toBe(true)
  expect(reachesEnd({ kind: 'credits', start: 1300, end: 1370, exact: true }, 1400)).toBe(false)
})

it('passar para o próximo só conta como visto no fim ou nos créditos', () => {
  const credits = [{ kind: 'credits' as const, start: 1200, end: 1290, exact: true }]
  expect(nearlyOver([], 120, 1440)).toBe(false)
  expect(nearlyOver([], 1290, 1440)).toBe(false)
  expect(nearlyOver([], 1296, 1440)).toBe(true)
  expect(nearlyOver(credits, 1199, 1440)).toBe(false)
  expect(nearlyOver(credits, 1201, 1440)).toBe(true)
  // vídeo curto: o aviso do próximo aparece nos últimos 40 s
  expect(nearlyOver([], 200, 240)).toBe(true)
  // "créditos" no começo do episódio não são o fim dele
  expect(nearlyOver([{ kind: 'credits', start: 60, end: 90, exact: true }], 100, 1440)).toBe(false)
})

describe('fetchParts', () => {
  const fetchFn = vi.fn()
  const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body })
  beforeEach(() => {
    clearSkipCache()
    fetchFn.mockReset()
    vi.stubGlobal('fetch', fetchFn)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('só manda números, e o mesmo episódio não pede de novo', async () => {
    fetchFn.mockResolvedValue(reply(ANISKIP))
    expect(await fetchParts({ malId: 52991, episode: 2 })).toHaveLength(4)
    expect(await fetchParts({ malId: 52991, episode: 2 })).toHaveLength(4)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://api.aniskip.com/v2/skip-times/52991/2?types=op&types=ed&types=recap&types=mixed-op&types=mixed-ed&episodeLength=0',
    )
    // nem de que página veio, nem cookies
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ referrerPolicy: 'no-referrer', credentials: 'omit' })
  })

  it('série e filme vão para a TheIntroDB', async () => {
    fetchFn.mockResolvedValue(reply(INTRODB))
    await fetchParts({ imdbId: 'tt0944947', season: 1, episode: 2 })
    await fetchParts({ imdbId: 'tt1160419' })
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual([
      'https://api.theintrodb.org/v4/media?imdb_id=tt0944947&season=1&episode=2&details=true',
      'https://api.theintrodb.org/v4/media?imdb_id=tt1160419&details=true',
    ])
  })

  it('id que não é do IMDb não sai daqui', async () => {
    expect(await fetchParts({ imdbId: 'kitsu:123' })).toEqual([])
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('sem dados do episódio: lista vazia, sem insistir', async () => {
    fetchFn.mockResolvedValue(reply({ found: false }, 404))
    expect(await fetchParts({ malId: 1, episode: 1 })).toEqual([])
    await fetchParts({ malId: 1, episode: 1 })
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('falha ou demora devolve lista vazia, e a próxima vez tenta de novo', async () => {
    vi.useFakeTimers()
    fetchFn.mockRejectedValueOnce(new Error('sem rede'))
    expect(await fetchParts({ malId: 1, episode: 1 })).toEqual([])
    fetchFn.mockReturnValueOnce(new Promise(() => {}))
    const slow = fetchParts({ malId: 1, episode: 1 })
    await vi.advanceTimersByTimeAsync(8000)
    expect(await slow).toEqual([])
    fetchFn.mockResolvedValueOnce(reply(ANISKIP))
    expect(await fetchParts({ malId: 1, episode: 1 })).toHaveLength(4)
  })
})

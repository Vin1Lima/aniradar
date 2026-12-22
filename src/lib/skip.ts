// Trechos que dá para pular: abertura, recapitulação e créditos. Vêm dos capítulos do arquivo ou de
// duas bases públicas (AniSkip, para animes; TheIntroDB, para filmes e séries). As mesmas regras
// estão em SkipParts.kt, no Android.

export type SkipKind = 'intro' | 'recap' | 'credits'

export interface SkipPart {
  kind: SkipKind
  /** segundos */
  start: number
  /** null: vai até o fim do vídeo */
  end: number | null
  /** duração do vídeo em que o trecho foi medido */
  length?: number
  /** pode ter história no trecho (ela segue durante a abertura, ou o nome não dá certeza): nunca pula sozinho */
  scene?: true
}

/**
 * Trecho conferido com o vídeo aberto. exact: pode pular sozinho (os tempos são deste arquivo, ou de um
 * com a mesma duração, e não há história no meio).
 */
export interface FittedPart {
  kind: SkipKind
  start: number
  end: number
  exact: boolean
}

/** O episódio, só por números: é tudo o que as bases recebem. */
export type SkipQuery = { malId: number; episode: number } | { imdbId: string; season?: number; episode?: number }

/** Diferença de duração em que os tempos ainda são os mesmos, e em que ainda ajudam. */
export const EXACT_SECS = 5
export const NEAR_SECS = 60
const TIMEOUT_MS = 8000
const MIN_SECS = 5
/** abertura ou recapitulação maior que isto é erro de quem marcou */
const MAX_SECS = 300
/** perto do fim do trecho o botão já não serve */
const TAIL_SECS = 2
/** créditos que terminam a menos disto do fim: não há cena depois */
const END_SECS = 15
/** o aviso do próximo episódio aparece quando falta isto */
export const UP_NEXT_SECS = 40
const OVER_FRACTION = 0.9

export const SKIP_LABEL: Record<SkipKind, string> = {
  intro: 'Pular abertura',
  recap: 'Pular recapitulação',
  credits: 'Pular créditos',
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : [])

const ANISKIP_KIND: Record<string, SkipKind | undefined> = {
  op: 'intro',
  'mixed-op': 'intro',
  ed: 'credits',
  'mixed-ed': 'credits',
  recap: 'recap',
}

export function parseAniSkip(data: unknown): SkipPart[] {
  if (!isRecord(data)) return []
  return list(data.results).flatMap((r): SkipPart[] => {
    const kind = ANISKIP_KIND[String(r.skipType)]
    const { startTime: start, endTime: end } = isRecord(r.interval) ? r.interval : {}
    if (!kind || !num(start) || !num(end)) return []
    return [
      {
        kind,
        start,
        end,
        ...(num(r.episodeLength) && r.episodeLength > 0 ? { length: r.episodeLength } : {}),
        ...(String(r.skipType).startsWith('mixed') ? { scene: true } : {}),
      },
    ]
  })
}

export function parseIntroDb(data: unknown): SkipPart[] {
  if (!isRecord(data)) return []
  const length = num(data.group_duration_ms) && data.group_duration_ms > 0 ? { length: data.group_duration_ms / 1000 } : {}
  return (['intro', 'recap', 'credits'] as const).flatMap((kind) =>
    list(data[kind]).map((r) => ({
      kind,
      start: num(r.start_ms) ? r.start_ms / 1000 : 0,
      end: num(r.end_ms) ? r.end_ms / 1000 : null,
      ...length,
    })),
  )
}

const CHAPTER_KIND: [SkipKind, RegExp][] = [
  ['intro', /^((op|opening|abertura)( (theme|song|credits))?|theme song)( ?\d+)?$/],
  ['credits', /^(ed|ending|encerramento|credits|creditos|outro)( ?\d+)?$/],
  ['recap', /^(recap|resumo|previously)$/],
]

/** algum capítulo parece a abertura, mesmo sem dar certeza de onde ela está */
const OPENING_LIKE = /\b(op|opening|abertura|theme)( ?\d+)?\b/

/** Os capítulos do arquivo que são abertura, recapitulação ou créditos, pelo nome. */
export function chapterParts(chapters: { title?: string; time: number }[], duration: number | null): SkipPart[] {
  const named = chapters.map((c, i) => {
    const name = (c.title ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const kind = CHAPTER_KIND.find(([, re]) => re.test(name))?.[0]
    return { name, kind, start: c.time, end: chapters[i + 1]?.time ?? duration }
  })
  const hasOpening = named.some((c) => OPENING_LIKE.test(c.name))
  return named.flatMap(({ name, kind, start, end }): SkipPart[] => {
    if (kind) return [{ kind, start, end }]
    // "Intro" costuma ser a cena antes da abertura: só vale sozinha e com tamanho de abertura, e é palpite
    const secs = end == null ? 0 : end - start
    return name === 'intro' && !hasOpening && secs >= 20 && secs <= 180 ? [{ kind: 'intro', start, end, scene: true }] : []
  })
}

/** Confere os trechos com a duração do vídeo aberto. O capítulo do arquivo vence a internet, menos se é palpite. */
export function fitParts(chapters: SkipPart[], online: SkipPart[], duration: number | null): FittedPart[] {
  if (!duration || duration <= 0) return []
  const fit = (p: SkipPart, exact: boolean): FittedPart[] => {
    const end = Math.min(p.end ?? duration, duration)
    const secs = end - p.start
    if (p.start < 0 || secs < MIN_SECS || (p.kind !== 'credits' && secs > MAX_SECS)) return []
    return [{ kind: p.kind, start: p.start, end, exact }]
  }
  const gap = (p: SkipPart) => (p.length == null ? NEAR_SECS : Math.abs(p.length - duration))
  return (['intro', 'recap', 'credits'] as const)
    .flatMap((kind) => {
      const own = chapters.filter((p) => p.kind === kind).flatMap((p) => fit(p, !p.scene))
      if (own.some((p) => p.exact)) return own
      const found = online.filter((p) => p.kind === kind && gap(p) <= NEAR_SECS)
      const best = Math.min(...found.map(gap))
      const fromNet = found.filter((p) => gap(p) === best).flatMap((p) => fit(p, best <= EXACT_SECS && !p.scene))
      return fromNet.length ? fromNet : own
    })
    .sort((a, b) => a.start - b.start)
}

/** O trecho que está tocando agora. */
export const partAt = (parts: FittedPart[], time: number): FittedPart | null =>
  parts.find((p) => time >= p.start && time < p.end - TAIL_SECS) ?? null

export const reachesEnd = (part: FittedPart, duration: number): boolean => duration - part.end <= END_SECS

/** Já dá para contar como visto ao passar para o próximo: nos créditos, ou quase no fim. */
export const nearlyOver = (parts: FittedPart[], time: number, duration: number): boolean =>
  time >= duration * OVER_FRACTION ||
  duration - time <= UP_NEXT_SECS ||
  parts.some((p) => p.kind === 'credits' && p.start > duration / 2 && time >= p.start)

function request(q: SkipQuery): { url: string; parse: (data: unknown) => SkipPart[] } | null {
  if ('malId' in q) {
    if (!Number.isInteger(q.malId) || !Number.isInteger(q.episode)) return null
    const types = ['op', 'ed', 'recap', 'mixed-op', 'mixed-ed'].map((t) => `types=${t}`).join('&')
    return { url: `https://api.aniskip.com/v2/skip-times/${q.malId}/${q.episode}?${types}&episodeLength=0`, parse: parseAniSkip }
  }
  if (!/^tt\d+$/.test(q.imdbId)) return null
  const episode = q.season != null && q.episode != null ? `&season=${q.season}&episode=${q.episode}` : ''
  return { url: `https://api.theintrodb.org/v4/media?imdb_id=${q.imdbId}${episode}&details=true`, parse: parseIntroDb }
}

const cache = new Map<string, Promise<SkipPart[]>>()
export const clearSkipCache = () => cache.clear()

/** Nunca rejeita: sem resposta, []. Guarda a resposta na memória. */
export function fetchParts(q: SkipQuery): Promise<SkipPart[]> {
  const r = request(q)
  if (!r) return Promise.resolve([])
  const kept = cache.get(r.url)
  if (kept) return kept
  const answer = load(r.url, r.parse).catch(() => {
    // sem rede ou demorou: a próxima vez tenta de novo
    cache.delete(r.url)
    return []
  })
  cache.set(r.url, answer)
  return answer
}

async function load(url: string, parse: (data: unknown) => SkipPart[]): Promise<SkipPart[]> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('demorou'))
      abort.abort()
    }, TIMEOUT_MS)
  })
  const get = async () => {
    const res = await fetch(url, { signal: abort.signal, referrerPolicy: 'no-referrer', credentials: 'omit' })
    if (res.status === 404) return []
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return parse(await res.json())
  }
  try {
    return await Promise.race([get(), late])
  } finally {
    clearTimeout(timer)
  }
}

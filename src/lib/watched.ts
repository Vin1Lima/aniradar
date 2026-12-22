// Os animes e séries que tocaram no player, cada um com o último episódio: a linha
// "Continuar assistindo" da tela inicial. Vai para a conta como a posição dos vídeos.

import { noteWrite } from './account/writes'
import { entryLink, progressLabel, type AnimeList, type ListEntry } from './list'

export const WATCHED_KEY = 'aniradar:watched:v1'
/** quantos títulos assistidos aparecem na linha */
export const CONTINUE_MAX = 20
/** quantos ficam guardados (os escondidos contam, para o × valer nos outros aparelhos) */
export const MAX_ENTRIES = 200

/** O anime (número do AniList) ou a série ("tt…" do IMDb) que está tocando. */
export interface WatchedShow {
  id: number | string
  kind?: 'series'
  title: string
  cover: string
  /** total de episódios agora, na contagem da lista */
  total?: number
}

export interface Watched extends WatchedShow {
  /** o episódio como o player o chama: "5" (anime) ou "2:5" (temporada 2, episódio 5) */
  episode: string
  /** nome do vídeo na posição guardada (resume) */
  resumeKey: string
  at: number
  /** lugar do episódio na contagem da lista: séries contam por todas as temporadas */
  ordinal?: number
  /** tirado da linha com o × */
  hidden?: boolean
}

export type WatchedMap = Record<string, Watched>

export interface ContinueItem {
  key: string
  to: string
  title: string
  cover: string
  subtitle: string
  /** está na Minha lista como "Assistindo": o cartão tem o +1 */
  listId?: number | string
  /** veio do que foi assistido: o cartão tem o × */
  removable: boolean
}

function isWatched(v: unknown, key: string): v is Watched {
  if (!v || typeof v !== 'object') return false
  const w = v as Record<string, unknown>
  return (
    (typeof w.id === 'number' || typeof w.id === 'string') &&
    String(w.id) === key &&
    typeof w.title === 'string' &&
    typeof w.cover === 'string' &&
    typeof w.episode === 'string' &&
    typeof w.resumeKey === 'string' &&
    typeof w.at === 'number' &&
    Number.isFinite(w.at)
  )
}

export function loadWatched(storage: Storage = localStorage): WatchedMap {
  let data: unknown
  try {
    data = JSON.parse(storage.getItem(WATCHED_KEY) ?? '{}')
  } catch {
    return {}
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  return Object.fromEntries(Object.entries(data).filter(([k, v]) => isWatched(v, k))) as WatchedMap
}

function save(storage: Storage, all: WatchedMap) {
  const keys = Object.keys(all)
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => all[a].at - all[b].at)
    for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete all[k]
  }
  try {
    storage.setItem(WATCHED_KEY, JSON.stringify(all))
    noteWrite(WATCHED_KEY)
  } catch {
    // armazenamento cheio ou bloqueado: a linha só não lembra este
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new StorageEvent('storage', { key: WATCHED_KEY }))
}

/** A hora da mudança, sempre depois da anterior (que pode ter vindo de um aparelho adiantado). */
const after = (previous: Watched | undefined, now: number) => Math.max(now, (previous?.at ?? -Infinity) + 1)

/** Um episódio começou a tocar: o título vai para o começo da linha, com esse episódio. */
export function recordWatched(
  show: WatchedShow,
  episode: string,
  resumeKey: string,
  storage: Storage = localStorage,
  now = Date.now(),
  ordinal?: number,
) {
  const all = loadWatched(storage)
  const { id, title, cover, total } = show
  all[String(id)] = { id, ...(show.kind ? { kind: show.kind } : {}), title, cover, episode, resumeKey, at: after(all[String(id)], now), ...(ordinal ? { ordinal } : {}), ...(total ? { total } : {}) }
  save(storage, all)
}

/** O ×: some da linha (e dos outros aparelhos) até outro episódio tocar. */
export function hideWatched(id: number | string, storage: Storage = localStorage, now = Date.now()) {
  const all = loadWatched(storage)
  const item = all[String(id)]
  if (!item) return
  all[String(id)] = { ...item, hidden: true, at: after(item, now) }
  save(storage, all)
}

/** "5" → "Ep 5"; "2:5" → "T2 · Ep 5". */
export function episodeText(episode: string): string {
  const [season, ep] = episode.includes(':') ? episode.split(':') : [null, episode]
  return season ? `T${season} · Ep ${ep}` : `Ep ${ep}`
}

/** A página do título, já no episódio. */
const linkOf = (w: Watched, episode: string) =>
  `${w.kind ? `/titulo/${w.kind}/${w.id}` : `/anime/${w.id}`}?ep=${encodeURIComponent(episode)}`

/** O +1 da lista depois deste episódio: vale o progresso da lista (o toque mostra o efeito). */
const listIsNewer = (w: Watched, e: ListEntry | undefined): e is ListEntry =>
  e?.status === 'WATCHING' && e.updatedAt > w.at

/**
 * O episódio em que a pessoa está, no cartão e na página. Na lista, "Ep 6 de 12" são os vistos: o que
 * vem é o 7. Série não diz a temporada: fica o que tocou.
 */
export const currentEpisode = (w: Watched, e: ListEntry | undefined): string =>
  !w.kind && listIsNewer(w, e) ? String(Math.min(e.progress + 1, e.totalEpisodes ?? Infinity)) : w.episode

/**
 * A linha "Continuar assistindo": primeiro o que foi assistido (mais recente antes, até 20), depois
 * o que está como "Assistindo" na Minha lista e ainda não apareceu.
 */
export function continueItems(
  watched: WatchedMap,
  list: AnimeList,
  left: (resumeKey: string) => number | undefined,
): ContinueItem[] {
  const recent = Object.values(watched)
    .filter((w) => !w.hidden)
    .sort((a, b) => b.at - a.at)
    .slice(0, CONTINUE_MAX)
    .map((w): ContinueItem => {
      const key = String(w.id)
      const secs = left(w.resumeKey)
      const mins = secs === undefined ? 0 : Math.max(1, Math.round(secs / 60))
      const rest = secs === undefined ? '' : mins === 1 ? ' · falta 1 min' : ` · faltam ${mins} min`
      const entry = list[key]
      const inList = entry?.status === 'WATCHING'
      // terminar o episódio também anda na lista: só o que passou dele muda o texto da série
      const moved = listIsNewer(w, entry) && !(w.kind && w.ordinal === entry.progress)
      const subtitle = moved ? progressLabel(entry) : episodeText(w.episode) + rest
      return {
        key,
        to: linkOf(w, currentEpisode(w, entry)),
        title: w.title,
        cover: w.cover,
        subtitle,
        ...(inList ? { listId: list[key].id } : {}),
        removable: true,
      }
    })
  // o × tira da linha também quem está "Assistindo" na lista (a lista continua igual)
  const hidden = Object.values(watched).filter((w) => w.hidden).map((w) => String(w.id))
  const shown = new Set([...recent.map((i) => i.key), ...hidden])
  const fromList = Object.values(list)
    .filter((e) => e.status === 'WATCHING' && !shown.has(String(e.id)))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(
      (e): ContinueItem => ({
        key: String(e.id),
        to: entryLink(e),
        title: e.title,
        cover: e.cover,
        subtitle: progressLabel(e),
        listId: e.id,
        removable: false,
      }),
    )
  return [...recent, ...fromList]
}

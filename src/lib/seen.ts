// O que terminou no player anda sozinho na Minha lista (o +1 sem apertar) e marca os episódios vistos.

import { upsertEntry, type AnimeList, type ListEntry } from './list'
import type { WatchedMap } from './watched'

/**
 * Os filmes que tocaram desde que o app abriu, pelo nome (o player só guarda o nome): qual foi e quando
 * começou. Outro filme com o mesmo nome não conta como visto.
 */
export const playedFilms = new Map<string, { id: number | string; at: number }>()

/** A lista depois dos vídeos que terminaram. A mesma referência se nada muda. */
export function applySeen(
  list: AnimeList,
  watched: WatchedMap,
  finishedAt: (key: string) => number | undefined,
  films: ReadonlyMap<string, { id: number | string; at: number }> = new Map(),
): AnimeList {
  let next = list
  const advance = (e: ListEntry | undefined, n: number | undefined, at: number | undefined, now?: number) => {
    if (!e || at === undefined || n === undefined || !Number.isInteger(n) || n < 1) return
    // mexeu na lista depois do fim: vale a mão da pessoa
    if (at <= e.updatedAt || e.status === 'DROPPED') return
    // o total da lista é de quando ela foi gravada: a série pode ter ganhado uma temporada
    const newSeason = e.totalEpisodes != null && n > e.totalEpisodes
    if (e.status === 'COMPLETED' && !newSeason) return
    const total = now ?? (e.kind === 'series' && newSeason ? null : e.totalEpisodes)
    const progress = Math.max(e.progress, Math.min(n, total ?? Infinity))
    const status = total != null && progress >= total ? 'COMPLETED' : 'WATCHING'
    if (progress === e.progress && status === e.status) return
    // com a hora do fim, dois aparelhos chegam ao mesmo resultado
    next = upsertEntry(next, { ...e, progress, status, totalEpisodes: total }, at)
  }

  // duas séries com o mesmo nome dividem a posição guardada: vale a que tocou por último
  const all = Object.values(watched)
  const latest = new Map<string, number>()
  for (const w of all) latest.set(w.resumeKey, Math.max(w.at, latest.get(w.resumeKey) ?? -Infinity))
  for (const w of all) {
    if (w.at < latest.get(w.resumeKey)!) continue
    const total = Number.isInteger(w.total) && w.total! > 0 ? w.total : undefined
    advance(list[String(w.id)], w.kind ? w.ordinal : Number(w.episode), finishedAt(w.resumeKey), total)
  }

  for (const [title, film] of films) {
    const at = finishedAt(title)
    // antes de começar, é o fim de outro filme com o mesmo nome
    if (at !== undefined && at > film.at) advance(list[String(film.id)], 1, at)
  }
  return next
}

/** O episódio já foi visto: pela contagem da lista ou porque terminou no player. */
export const episodeSeen = (entry: ListEntry | undefined, ordinal: number | undefined, finished: boolean): boolean =>
  finished || (!!entry && ordinal !== undefined && ordinal <= entry.progress)

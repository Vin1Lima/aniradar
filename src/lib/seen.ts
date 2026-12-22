// O que terminou no player anda sozinho na Minha lista (o +1 sem apertar) e marca os episódios vistos.

import { upsertEntry, type AnimeList, type ListEntry } from './list'
import type { WatchedMap } from './watched'

/** A lista depois dos vídeos que terminaram. A mesma referência se nada muda. */
export function applySeen(
  list: AnimeList,
  watched: WatchedMap,
  finishedAt: (key: string) => number | undefined,
): AnimeList {
  let next = list
  const advance = (e: ListEntry | undefined, n: number | undefined, at: number | undefined) => {
    if (!e || at === undefined || n === undefined || !Number.isInteger(n) || n < 1) return
    // mexeu na lista depois do fim: vale a mão da pessoa
    if (at <= e.updatedAt || e.status === 'COMPLETED' || e.status === 'DROPPED') return
    const progress = Math.max(e.progress, Math.min(n, e.totalEpisodes ?? Infinity))
    const status = e.totalEpisodes != null && progress >= e.totalEpisodes ? 'COMPLETED' : 'WATCHING'
    if (progress === e.progress && status === e.status) return
    // com a hora do fim, dois aparelhos chegam ao mesmo resultado
    next = upsertEntry(next, { ...e, progress, status }, at)
  }

  for (const w of Object.values(watched)) {
    advance(list[String(w.id)], w.kind ? w.ordinal : Number(w.episode), finishedAt(w.resumeKey))
  }

  // o filme é guardado pelo nome: com dois iguais não dá para saber qual foi
  const movies = Object.values(list).filter((e) => e.kind === 'movie')
  for (const e of movies) {
    if (movies.filter((m) => m.title === e.title).length === 1) advance(e, 1, finishedAt(e.title))
  }
  return next
}

/** O episódio já foi visto: pela contagem da lista ou porque terminou no player. */
export const episodeSeen = (entry: ListEntry | undefined, ordinal: number | undefined, finished: boolean): boolean =>
  finished || (!!entry && ordinal !== undefined && ordinal <= entry.progress)

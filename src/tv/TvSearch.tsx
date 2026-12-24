import type { ReactNode } from 'react'
import { browseAnime } from '../api/anilist'
import { getCatalog } from '../api/cinemeta'
import type { TitleSummary, TitleType } from '../api/cinemeta'
import AnimeCard from '../components/AnimeCard'
import Row from '../components/Row'
import { displayTitle } from '../lib/text'
import { useAsync } from '../lib/useAsync'
import { useSearchText } from '../lib/useSearchText'

const SHOWN = 20

function Results<T>({ title, load, query, card }: { title: string; load: () => Promise<T[]>; query: string; card: (item: T) => ReactNode }) {
  const q = useAsync(load, [query])
  if (q.error) return <p className="hint">{title}: a busca não respondeu agora.</p>
  if (!q.data) return <p className="hint">Procurando em {title.toLowerCase()}…</p>
  if (q.data.length === 0) return <p className="hint">Nada em {title.toLowerCase()}.</p>
  return <Row title={title}>{q.data.slice(0, SHOWN).map(card)}</Row>
}

const titleCard = (t: TitleSummary) => (
  <AnimeCard key={t.id} to={`/titulo/${t.type}/${t.id}`} title={t.name} cover={t.poster ?? ''} subtitle={t.year || undefined} />
)

/** Uma busca só para tudo: digitar no controle já é demorado. */
export default function TvSearch() {
  const { text, search, type } = useSearchText()
  const query = search.trim()
  const titles = (kind: TitleType) => () => getCatalog(kind, { search: query })
  return (
    <div className="page">
      <h1 className="page-title">Buscar</h1>
      <div className="filters">
        <input
          type="search"
          className="tv-search"
          placeholder="Nome do anime, filme ou série"
          aria-label="Nome do anime, filme ou série"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
      </div>
      {!query ? (
        <p className="hint">Aperte OK no campo para abrir o teclado.</p>
      ) : (
        <>
          <Results
            title="Animes"
            query={query}
            load={() => browseAnime({ search: query }, 1).then((r) => r.media)}
            card={(m) => <AnimeCard key={m.id} id={m.id} title={displayTitle(m.title)} cover={m.coverImage.large} subtitle={m.seasonYear ?? undefined} />}
          />
          <Results title="Filmes" query={query} load={titles('movie')} card={titleCard} />
          <Results title="Séries" query={query} load={titles('series')} card={titleCard} />
        </>
      )}
    </div>
  )
}

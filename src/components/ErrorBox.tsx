import { AniListError } from '../api/anilist'
import { NotFoundError } from '../api/errors'
import NotFound from './NotFound'

function messageFor(error: Error): string {
  if (error instanceof AniListError) {
    if (error.kind === 'rate-limit') return 'Muitas consultas ao AniList. Espere um minuto e tente de novo.'
    if (error.kind === 'network') return 'Sem conexão com a internet.'
  }
  return 'Algo deu errado ao carregar.'
}

export default function ErrorBox({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (error instanceof NotFoundError) return <NotFound message={error.message} />
  return (
    <div className="error-box" role="alert">
      <p>{messageFor(error)}</p>
      <button className="btn" onClick={onRetry}>
        Tentar de novo
      </button>
    </div>
  )
}

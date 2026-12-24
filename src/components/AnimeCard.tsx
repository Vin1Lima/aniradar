import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import LazyImg from './LazyImg'

interface Props {
  id?: number
  /** destino do clique; o padrão é a página do anime */
  to?: string
  title: string
  cover: string
  subtitle?: ReactNode
  action?: ReactNode
}

/** Capa com título; serve para animes, filmes e séries. */
export default function AnimeCard({ id, to, title, cover, subtitle, action }: Props) {
  return (
    <div className="card">
      <Link to={to ?? `/anime/${id}`} className="card-link" title={title}>
        <div className="card-cover">
          {cover ? <LazyImg src={cover} /> : <span className="card-noimg">{title}</span>}
        </div>
        <div className="card-title">{title}</div>
      </Link>
      {(subtitle || action) && (
        <div className="card-meta">
          {subtitle && <span className="card-sub">{subtitle}</span>}
          {action}
        </div>
      )}
    </div>
  )
}

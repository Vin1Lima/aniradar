import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface Props {
  id: number
  title: string
  cover: string
  subtitle?: ReactNode
  action?: ReactNode
}

export default function AnimeCard({ id, title, cover, subtitle, action }: Props) {
  return (
    <div className="card">
      <Link to={`/anime/${id}`} className="card-link" title={title}>
        <div className="card-cover">
          <img src={cover} alt="" loading="lazy" />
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

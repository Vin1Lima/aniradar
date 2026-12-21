import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export default function Row({ title, more, children }: { title: string; more?: string; children: ReactNode }) {
  return (
    <section className="row">
      <div className="row-head">
        <h2 className="row-title">{title}</h2>
        {more && (
          <Link className="row-more" to={more}>
            Ver todos
          </Link>
        )}
      </div>
      <div className="row-scroll">{children}</div>
    </section>
  )
}

import { NavLink } from 'react-router-dom'

const LINKS = [
  { to: '/', label: 'Início', icon: '⌂' },
  { to: '/lista', label: 'Minha lista', icon: '☰' },
  { to: '/calendario', label: 'Calendário', icon: '◷' },
  { to: '/catalogo', label: 'Catálogo', icon: '⌕' },
  { to: '/torrents', label: 'Torrents', icon: '⇩' },
]

export default function Nav() {
  return (
    <header className="nav">
      <NavLink to="/" className="brand">
        Ani<span>Radar</span>
      </NavLink>
      <nav className="nav-links">
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.to === '/'} className="nav-link">
            <span className="nav-icon" aria-hidden>
              {l.icon}
            </span>
            <span>{l.label}</span>
          </NavLink>
        ))}
      </nav>
    </header>
  )
}

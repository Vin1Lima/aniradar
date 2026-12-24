import { NavLink } from 'react-router-dom'
import { ICONS } from '../components/Nav'

const LINKS = [
  { to: '/', label: 'Início', icon: ICONS.home },
  { to: '/busca', label: 'Buscar', icon: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l4.5 4.5' },
  { to: '/catalogo', label: 'Animes', icon: ICONS.anime },
  { to: '/filmes', label: 'Filmes', icon: ICONS.movie },
  { to: '/series', label: 'Séries', icon: ICONS.series },
  { to: '/lista', label: 'Minha lista', icon: ICONS.list },
  {
    to: '/ajustes',
    label: 'Ajustes',
    icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM9 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  },
]

export default function TvNav() {
  return (
    <nav className="tv-nav" data-zone="nav" aria-label="Menu">
      <p className="tv-brand">
        <img src="./icon.svg" alt="" />
        ViStream
      </p>
      {LINKS.map((l) => (
        <NavLink key={l.to} to={l.to} end={l.to === '/'} className={({ isActive }) => `tv-link${isActive ? ' active' : ''}`}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d={l.icon} />
          </svg>
          {l.label}
        </NavLink>
      ))}
    </nav>
  )
}

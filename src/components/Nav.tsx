import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAccount } from '../lib/account/AccountProvider'

// ícones de traço único, no mesmo peso do texto
export const ICONS: Record<string, string> = {
  home: 'M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z',
  anime: 'M12 3.5 14.3 9l5.7.4-4.4 3.7 1.4 5.6L12 15.6l-5 3.1 1.4-5.6L4 9.4 9.7 9z',
  movie: 'M4 6h16v12H4zM4 9.5h16M4 14.5h16M8 6v3.5M12 6v3.5M16 6v3.5M8 14.5V18M12 14.5V18M16 14.5V18',
  series: 'M3.5 7h17v11h-17zM8.5 3.5 12 7l3.5-3.5',
  list: 'M5 6.5h14M5 12h14M5 17.5h9',
  calendar: 'M4.5 6h15v13.5h-15zM4.5 10h15M8.5 3.5V7M15.5 3.5V7',
  torrent: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
}

const LINKS = [
  { to: '/', label: 'Início', icon: 'home' },
  { to: '/catalogo', label: 'Animes', icon: 'anime' },
  { to: '/filmes', label: 'Filmes', icon: 'movie' },
  { to: '/series', label: 'Séries', icon: 'series' },
  { to: '/lista', label: 'Minha lista', icon: 'list' },
  { to: '/calendario', label: 'Calendário', icon: 'calendar' },
  { to: '/torrents', label: 'Torrents', icon: 'torrent' },
]

export default function Nav() {
  return (
    <header className="nav">
      <NavLink to="/" className="brand" aria-label="ViStream, início">
        <img className="brand-mark" src="./icon.svg" alt="" />
        ViStream
      </NavLink>
      <nav className="nav-links">
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.to === '/'} className="nav-link">
            <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden>
              <path d={ICONS[l.icon]} />
            </svg>
            <span>{l.label}</span>
          </NavLink>
        ))}
      </nav>
      <AccountMenu />
    </header>
  )
}

/** Nome da conta, aviso de mudanças não enviadas e Sair. */
function AccountMenu() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!acc.account) return null
  const out = async (force: boolean) => {
    setBusy(true)
    setError(await acc.signOut(force))
    setBusy(false)
  }
  const waiting = acc.sync && acc.sync.pending > 0 && acc.sync.offline
  return (
    <div className="nav-account">
      <NavLink to="/conta" className="nav-account-name" title={`${acc.account.email}: minha conta`}>
        {acc.account.name}
      </NavLink>
      {waiting && <p className="nav-account-note">Sem internet: mudanças guardadas neste computador</p>}
      {error && (
        <p className="nav-account-note" role="alert">
          {error}
        </p>
      )}
      <button className="link-button" disabled={busy} onClick={() => void out(false)}>
        {busy ? 'Saindo…' : 'Sair'}
      </button>
      {error && (
        <button className="link-button" disabled={busy} onClick={() => void out(true)}>
          Sair mesmo assim (perde o que não foi enviado)
        </button>
      )}
    </div>
  )
}

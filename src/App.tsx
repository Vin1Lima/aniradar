import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { AccountProvider, useAccount } from './lib/account/AccountProvider'
import LegacyPrompt from './components/LegacyPrompt'
import Login, { NewPassword } from './pages/Login'
import ErrorBoundary from './components/ErrorBoundary'
import Nav from './components/Nav'
import AnimeDetail from './pages/AnimeDetail'
import Calendar from './pages/Calendar'
import Catalog from './pages/Catalog'
import Home from './pages/Home'
import MyList from './pages/MyList'
import Player from './pages/Player'
import TitlePage from './pages/TitlePage'
import Titles from './pages/Titles'
import Torrents from './pages/Torrents'

function NotFound() {
  return (
    <div className="page">
      <p className="hint">Página não encontrada.</p>
    </div>
  )
}

function Pages() {
  const location = useLocation()
  return (
    // a chave por rota faz o erro sumir quando o usuário navega para outra tela
    <ErrorBoundary key={location.pathname}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/anime/:id" element={<AnimeDetail />} />
        <Route path="/lista" element={<MyList />} />
        <Route path="/catalogo" element={<Catalog />} />
        <Route path="/filmes" element={<Titles key="movie" type="movie" />} />
        <Route path="/series" element={<Titles key="series" type="series" />} />
        <Route path="/titulo/:type/:id" element={<TitlePage />} />
        <Route path="/buscar" element={<Navigate to="/catalogo" replace />} />
        <Route path="/calendario" element={<Calendar />} />
        <Route path="/torrents" element={<Torrents />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  )
}

function Shell() {
  return (
    <div className="shell">
      <Nav />
      <main>
        <LegacyPrompt />
        <Pages />
      </main>
    </div>
  )
}

/** Com contas ligadas, o app só abre para quem entrou. */
function Gate() {
  const acc = useAccount()
  if (!acc.enabled) return <Shell />
  if (acc.recovery) return <NewPassword />
  if (acc.loading) {
    return (
      <main className="login">
        <p className="hint" role="status">
          Carregando…
        </p>
      </main>
    )
  }
  return acc.account ? <Shell /> : <Login />
}

export default function App({ client }: { client?: SupabaseClient | null }) {
  return (
    <AccountProvider client={client}>
      <HashRouter>
        <Routes>
          {/* janela do player do app de desktop: só os controles, sem o menu e sem pedir login */}
          <Route path="/player" element={<Player />} />
          <Route path="*" element={<Gate />} />
        </Routes>
      </HashRouter>
    </AccountProvider>
  )
}

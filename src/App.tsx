import { useLayoutEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { AccountProvider, useAccount } from './lib/account/AccountProvider'
import LegacyPrompt from './components/LegacyPrompt'
import UpdatePrompt from './components/UpdateBanner'
import Login, { NewPassword, TermsPrompt } from './pages/Login'
import Account from './pages/Account'
import LegalPage from './pages/Legal'
import { TERMS_VERSION } from './lib/legal'
import PartyAddress from './components/PartyAddress'
import ErrorBoundary from './components/ErrorBoundary'
import Nav from './components/Nav'
import NotFound from './components/NotFound'
import AnimeDetail from './pages/AnimeDetail'
import Calendar from './pages/Calendar'
import Catalog from './pages/Catalog'
import Home from './pages/Home'
import MyList from './pages/MyList'
import Player from './pages/Player'
import TitlePage from './pages/TitlePage'
import Titles from './pages/Titles'
import Torrents from './pages/Torrents'
import { useSeen } from './lib/useSeen'

function Pages() {
  const location = useLocation()
  const type = useNavigationType()
  // página nova começa do topo; no Voltar, o navegador e o catálogo cuidam da altura
  useLayoutEffect(() => {
    if (type !== 'POP') window.scrollTo(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])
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
        <Route path="/conta" element={<Account />} />
        <Route path="/privacidade" element={<LegalPage doc="privacidade" />} />
        <Route path="/termos" element={<LegalPage doc="termos" />} />
        <Route path="*" element={<div className="page"><NotFound message="Página não encontrada." /></div>} />
      </Routes>
    </ErrorBoundary>
  )
}

function Shell() {
  useSeen()
  return (
    <div className="shell">
      <Nav />
      <main>
        <LegacyPrompt />
        <PartyAddress />
        <Pages />
      </main>
    </div>
  )
}

/** Política e Termos abertos pelo endereço, sem conta: precisam ser lidos antes do cadastro. */
function PublicLegal({ doc }: { doc: 'privacidade' | 'termos' }) {
  return (
    <main className="legal-public">
      <LegalPage
        doc={doc}
        back={
          <a className="link-button" href="#/">
            Voltar ao ViStream
          </a>
        }
      />
    </main>
  )
}

/** Com contas ligadas, o app só abre para quem entrou e aceitou os termos atuais. */
function Gate() {
  const acc = useAccount()
  const { pathname } = useLocation()
  if (!acc.enabled) return <Shell />
  const legal = pathname === '/privacidade' ? 'privacidade' : pathname === '/termos' ? 'termos' : null
  if (legal && !acc.account) return <PublicLegal doc={legal} />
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
  if (!acc.account) return <Login />
  // sem internet não dá para registrar o aceite; pede na próxima vez que estiver online
  if (acc.account.termsVersion !== TERMS_VERSION && !acc.account.offline && !legal) return <TermsPrompt />
  return <Shell />
}

export default function App({ client }: { client?: SupabaseClient | null }) {
  return (
    <AccountProvider client={client}>
      <HashRouter>
        <Routes>
          {/* janela do player do app de desktop: só os controles, sem o menu e sem pedir login */}
          <Route path="/player" element={<Player />} />
          <Route
            path="*"
            element={
              <>
                <Gate />
                <UpdatePrompt />
              </>
            }
          />
        </Routes>
      </HashRouter>
    </AccountProvider>
  )
}

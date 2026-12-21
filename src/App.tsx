import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import Nav from './components/Nav'
import AnimeDetail from './pages/AnimeDetail'
import Calendar from './pages/Calendar'
import Home from './pages/Home'
import MyList from './pages/MyList'
import Search from './pages/Search'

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
        <Route path="/buscar" element={<Search />} />
        <Route path="/calendario" element={<Calendar />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Nav />
      <main>
        <Pages />
      </main>
    </HashRouter>
  )
}

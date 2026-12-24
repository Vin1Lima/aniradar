import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import ErrorBoundary from '../components/ErrorBoundary'
import LegacyPrompt from '../components/LegacyPrompt'
import NotFound from '../components/NotFound'
import { AccountProvider, useAccount } from '../lib/account/AccountProvider'
import { TERMS_VERSION } from '../lib/legal'
import { useSeen } from '../lib/useSeen'
import AnimeDetail from '../pages/AnimeDetail'
import Catalog from '../pages/Catalog'
import Home from '../pages/Home'
import Login, { TermsPrompt } from '../pages/Login'
import MyList from '../pages/MyList'
import TitlePage from '../pages/TitlePage'
import Titles from '../pages/Titles'
import { IME_CANCEL, IME_DONE } from './keys'
import type { KeyHandler } from './keys'
import Picker from './Picker'
import { TvContext, useTv } from './tv'
import type { Tv } from './tv'
import TvNav from './TvNav'
import TvPlayer from './TvPlayer'
import TvSearch from './TvSearch'
import TvSettings from './TvSettings'
import TvUpdate from './TvUpdate'

function Pages() {
  const { pathname } = useLocation()
  const type = useNavigationType()
  useLayoutEffect(() => {
    if (type !== 'POP') window.scrollTo(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
  return (
    <ErrorBoundary key={pathname}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/busca" element={<TvSearch />} />
        <Route path="/anime/:id" element={<AnimeDetail />} />
        <Route path="/catalogo" element={<Catalog />} />
        <Route path="/filmes" element={<Titles key="movie" type="movie" />} />
        <Route path="/series" element={<Titles key="series" type="series" />} />
        <Route path="/titulo/:type/:id" element={<TitlePage />} />
        <Route path="/lista" element={<MyList />} />
        <Route path="/ajustes" element={<TvSettings />} />
        {/* endereços que só existem no PC e no celular */}
        <Route path="/torrents" element={<Navigate to="/ajustes" replace />} />
        <Route path="/conta" element={<Navigate to="/ajustes" replace />} />
        <Route path="*" element={<div className="page"><NotFound message="Página não encontrada." /></div>} />
      </Routes>
    </ErrorBoundary>
  )
}

function Shell() {
  useSeen()
  return (
    <>
      <TvNav />
      <main className="tv-main" data-zone="main">
        <LegacyPrompt />
        <Pages />
      </main>
    </>
  )
}

/** Com contas ligadas, o app só abre para quem entrou e aceitou os termos atuais. */
function Gate() {
  const acc = useAccount()
  if (!acc.enabled) return <Shell />
  if (acc.loading) return <p className="tv-loading" role="status">Carregando…</p>
  if (!acc.account) return <Login />
  if (acc.account.termsVersion !== TERMS_VERSION && !acc.account.offline) return <TermsPrompt />
  return <Shell />
}

function ExitPrompt({ onStay }: { onStay: () => void }) {
  const { keys, exit, focus } = useTv()
  useEffect(() => {
    focus.ensure()
    return keys.push((key) => {
      if (key !== 'back') return false
      onStay()
      return true
    })
  }, [keys, focus, onStay])
  return (
    <div className="tv-dim">
      <div className="tv-ask" role="dialog" aria-label="Sair do ViStream?" data-scope>
        <h2>Sair do ViStream?</h2>
        <button className="btn btn-primary" onClick={onStay}>
          Continuar aqui
        </button>
        <button className="btn" onClick={exit}>
          Sair
        </button>
      </div>
    </div>
  )
}

/** As teclas que nenhuma janela quis: setas, OK e Voltar. */
function Remote() {
  const { keys, focus } = useTv()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [leaving, setLeaving] = useState(false)

  const onKey: KeyHandler = (key, e) => {
    const editing = focus.editing()
    if (key === 'back') {
      const modal = document.querySelector<HTMLElement>('[aria-modal="true"] button')
      if (editing) focus.stopEditing()
      // as janelas que também existem no PC: o primeiro botão delas é o de fechar
      else if (modal) modal.click()
      else if (pathname === '/') setLeaving(true)
      else if ((history.state as { idx?: number } | null)?.idx) navigate(-1)
      else navigate('/', { replace: true })
      return true
    }
    if (key === 'ok') {
      // no teclado do PC, OK dentro do campo encerra a digitação
      if (editing) focus.stopEditing()
      else if (!e.repeat) focus.press()
      return true
    }
    if (key === 'up' || key === 'down' || ((key === 'left' || key === 'right') && !editing)) {
      focus.move(key)
      return true
    }
    return false
  }
  const latest = useRef(onKey)
  latest.current = onKey
  useEffect(() => keys.push((key, e) => latest.current(key, e)), [keys])

  // "Concluído" e "Cancelar" do teclado da TV
  useEffect(() => {
    const onIme = (e: KeyboardEvent) => {
      if (e.keyCode === IME_DONE || e.keyCode === IME_CANCEL) focus.stopEditing()
    }
    window.addEventListener('keydown', onIme)
    return () => window.removeEventListener('keydown', onIme)
  }, [focus])

  // o foco nunca se perde: confere quando a tela muda, e de vez em quando
  useEffect(() => {
    let frame = 0
    const check = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        focus.ensure()
      })
    }
    const watch = new MutationObserver(check)
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
    const every = setInterval(check, 700)
    check()
    return () => {
      watch.disconnect()
      clearInterval(every)
      cancelAnimationFrame(frame)
    }
  }, [focus])

  return leaving ? <ExitPrompt onStay={() => setLeaving(false)} /> : null
}

function Offline() {
  const [off, setOff] = useState(() => navigator.onLine === false)
  useEffect(() => {
    const down = () => setOff(true)
    const up = () => setOff(false)
    window.addEventListener('offline', down)
    window.addEventListener('online', up)
    return () => {
      window.removeEventListener('offline', down)
      window.removeEventListener('online', up)
    }
  }, [])
  return off ? (
    <p className="tv-offline" role="alert">
      Sem internet. Confira a rede da TV; o ViStream continua sozinho quando ela voltar.
    </p>
  ) : null
}

export default function TvApp({ tv, client }: { tv: Tv; client?: SupabaseClient | null }) {
  return (
    <TvContext.Provider value={tv}>
      <AccountProvider client={client}>
        <HashRouter>
          <div className="tv-app">
            <Gate />
          </div>
          <Picker />
          <Offline />
          <Remote />
          <TvUpdate />
          <TvPlayer />
        </HashRouter>
      </AccountProvider>
    </TvContext.Provider>
  )
}

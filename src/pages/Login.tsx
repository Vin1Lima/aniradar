import { useState, type FormEvent, type ReactNode } from 'react'
import { MIN_PASSWORD, useAccount } from '../lib/account/AccountProvider'
import { isTv } from '../lib/desktop'
import PosterWall from '../components/PosterWall'
import { LegalSheet, type LegalDoc } from './Legal'

type Mode = 'entrar' | 'criar' | 'esqueci'

/** Fundo das telas de conta: parede de capas apagada e o cartão no centro. */
export function LoginScreen({
  label,
  onSubmit,
  sheet,
  onCloseSheet,
  children,
}: {
  label: string
  onSubmit?: (e: FormEvent) => void
  sheet?: LegalDoc | null
  onCloseSheet?: () => void
  children: ReactNode
}) {
  return (
    <main className="login">
      {/* na TV, 40 capas de fundo pesam mais do que enfeitam */}
      {!isTv() && <PosterWall />}
      <form className="login-card" onSubmit={onSubmit} aria-label={label}>
        <div className="login-head">
          <img className="login-mark" src="./icon.svg" alt="" />
          <p className="login-brand">ViStream</p>
          <p className="login-tagline">Animes, filmes e séries, de onde você parou.</p>
        </div>
        {children}
      </form>
      {sheet && onCloseSheet && <LegalSheet doc={sheet} onClose={onCloseSheet} />}
    </main>
  )
}

/** Link que abre a Política ou os Termos por cima da tela. */
function DocLink({ doc, onOpen, children }: { doc: LegalDoc; onOpen: (d: LegalDoc) => void; children: ReactNode }) {
  return (
    <a
      href={`#/${doc}`}
      onClick={(e) => {
        e.preventDefault()
        onOpen(doc)
      }}
    >
      {children}
    </a>
  )
}

/** "Li e aceito os Termos e a Política": começa desmarcada, como a LGPD pede. */
export function ConsentBox({
  checked,
  onChange,
  onOpen,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  onOpen: (d: LegalDoc) => void
}) {
  return (
    <label className="login-consent">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        Li e aceito os{' '}
        <DocLink doc="termos" onOpen={onOpen}>
          Termos de uso
        </DocLink>{' '}
        e a{' '}
        <DocLink doc="privacidade" onOpen={onOpen}>
          Política de privacidade
        </DocLink>
        , e tenho 18 anos ou mais.
      </span>
    </label>
  )
}

/** Entrar, criar conta e pedir o link de troca de senha. */
export default function Login() {
  const acc = useAccount()
  const [mode, setMode] = useState<Mode>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [consent, setConsent] = useState(false)
  const [remember, setRememberBox] = useState(acc.remember)
  const [sheet, setSheet] = useState<LegalDoc | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  function go(next: Mode) {
    setMode(next)
    setError(null)
    setInfo(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    if (mode === 'criar' && !consent) {
      setError('Para criar a conta, marque que leu e aceita os Termos de uso e a Política de privacidade.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'entrar') {
        setError(await acc.signIn(email, password, remember))
      } else if (mode === 'criar') {
        const res = await acc.signUp(name, email, password, remember)
        if (res === 'confirm') setInfo('Confira seu e-mail para ativar a conta e depois entre.')
        else if (res !== 'ok') setError(res.error)
      } else {
        const err = await acc.sendRecovery(email)
        if (err) setError(err)
        else setInfo(`Enviamos um link para ${email.trim()}. Abra o e-mail e escolha a senha nova.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : 'Trocar a senha'
  const action = mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : 'Enviar o link'

  return (
    <LoginScreen label={title} onSubmit={onSubmit} sheet={sheet} onCloseSheet={() => setSheet(null)}>
      {mode === 'esqueci' ? (
        <>
          <h1 className="login-title">Trocar a senha</h1>
          <p className="login-note">Mandamos um link para o seu e-mail. Ele abre o ViStream no navegador, onde você escolhe a senha nova.</p>
        </>
      ) : (
        <div className="login-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'entrar'} onClick={() => go('entrar')}>
            Entrar
          </button>
          <button type="button" role="tab" aria-selected={mode === 'criar'} onClick={() => go('criar')}>
            Criar conta
          </button>
        </div>
      )}

      {mode === 'criar' && (
        <label className="login-field">
          Nome
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required />
        </label>
      )}
      <label className="login-field">
        E-mail
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      {mode !== 'esqueci' && (
        <label className="login-field">
          Senha
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'criar' ? 'new-password' : 'current-password'}
            minLength={mode === 'criar' ? MIN_PASSWORD : undefined}
            required
          />
        </label>
      )}
      {mode !== 'esqueci' && (
        <label className="login-remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRememberBox(e.target.checked)} />
          Manter conectado
        </label>
      )}
      {mode === 'criar' && <ConsentBox checked={consent} onChange={setConsent} onOpen={setSheet} />}

      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="login-info" role="status">
          {info}
        </p>
      )}

      <button className="btn btn-primary login-submit" disabled={busy}>
        {busy ? 'Aguarde…' : action}
      </button>
      {mode === 'entrar' && (
        <button type="button" className="link-button login-link" onClick={() => go('esqueci')}>
          Esqueci a senha
        </button>
      )}
      {mode === 'esqueci' && (
        <button type="button" className="link-button login-link" onClick={() => go('entrar')}>
          Voltar para entrar
        </button>
      )}
      {mode === 'criar' && (
        <p className="login-note login-center">
          Usamos seu nome e e-mail só para a sua conta.{' '}
          <DocLink doc="privacidade" onOpen={setSheet}>
            Privacidade
          </DocLink>
        </p>
      )}
    </LoginScreen>
  )
}

/** Conta sem o aceite da versão atual dos Termos e da Política: pede antes de abrir o app. */
export function TermsPrompt() {
  const acc = useAccount()
  const [consent, setConsent] = useState(false)
  const [sheet, setSheet] = useState<LegalDoc | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = !acc.account?.termsVersion

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!consent) {
      setError('Marque que leu e aceita para continuar.')
      return
    }
    setBusy(true)
    setError(await acc.acceptTerms())
    setBusy(false)
  }

  return (
    <LoginScreen label="Termos e privacidade" onSubmit={onSubmit} sheet={sheet} onCloseSheet={() => setSheet(null)}>
      <h1 className="login-title">{first ? 'Termos e privacidade' : 'Termos atualizados'}</h1>
      <p className="login-note">
        {first
          ? 'Antes de continuar, leia como o ViStream guarda e usa os dados da sua conta.'
          : 'Mudamos os Termos de uso ou a Política de privacidade. Leia a versão nova para continuar.'}
      </p>
      <ConsentBox checked={consent} onChange={setConsent} onOpen={setSheet} />
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary login-submit" disabled={busy}>
        {busy ? 'Aguarde…' : 'Continuar'}
      </button>
      <button type="button" className="link-button login-link" onClick={() => void acc.signOut()}>
        Sair
      </button>
    </LoginScreen>
  )
}

/** Aberta pelo link do e-mail de troca de senha. */
export function NewPassword() {
  const acc = useAccount()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(acc.recovery?.error ?? null)
  const [done, setDone] = useState(false)
  const broken = !!acc.recovery?.error

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const err = await acc.setNewPassword(password)
    setBusy(false)
    setError(err)
    if (!err) setDone(true)
  }

  return (
    <LoginScreen label="Senha nova" onSubmit={onSubmit}>
      <h1 className="login-title">Senha nova</h1>
      {done ? (
        <>
          <p className="login-info" role="status">
            Senha trocada. Use a senha nova para entrar no ViStream, no app e aqui.
          </p>
          <button type="button" className="btn btn-primary login-submit" onClick={acc.finishRecovery}>
            Continuar
          </button>
        </>
      ) : (
        <>
          {!broken && acc.recovery?.email && (
            <p className="login-info">
              Conta: <strong>{acc.recovery.email}</strong>
            </p>
          )}
          {!broken && (
            <label className="login-field">
              Senha nova
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                required
              />
            </label>
          )}
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          {broken ? (
            <button type="button" className="btn btn-primary login-submit" onClick={acc.finishRecovery}>
              Voltar para entrar
            </button>
          ) : (
            <button className="btn btn-primary login-submit" disabled={busy}>
              {busy ? 'Aguarde…' : 'Trocar a senha'}
            </button>
          )}
        </>
      )}
    </LoginScreen>
  )
}

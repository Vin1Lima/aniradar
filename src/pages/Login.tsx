import { useState, type FormEvent } from 'react'
import { MIN_PASSWORD, useAccount } from '../lib/account/AccountProvider'

type Mode = 'entrar' | 'criar' | 'esqueci'

function Brand() {
  return (
    <p className="brand login-brand">
      <span className="brand-mark" aria-hidden />
      ViStream
    </p>
  )
}

/** Entrar, criar conta e pedir o link de troca de senha. */
export default function Login() {
  const acc = useAccount()
  const [mode, setMode] = useState<Mode>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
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
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'entrar') {
        setError(await acc.signIn(email, password))
      } else if (mode === 'criar') {
        const res = await acc.signUp(name, email, password)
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
    <main className="login">
      <form className="login-card" onSubmit={onSubmit} aria-label={title}>
        <Brand />
        {mode === 'esqueci' ? (
          <>
            <h1 className="login-title">Trocar a senha</h1>
            <p className="hint">Mandamos um link para o seu e-mail. Ele abre o ViStream no navegador, onde você escolhe a senha nova.</p>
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
          <button type="button" className="link-button" onClick={() => go('esqueci')}>
            Esqueci a senha
          </button>
        )}
        {mode === 'esqueci' && (
          <button type="button" className="link-button" onClick={() => go('entrar')}>
            Voltar para entrar
          </button>
        )}
      </form>
    </main>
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
    <main className="login">
      <form className="login-card" onSubmit={onSubmit} aria-label="Senha nova">
        <Brand />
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
      </form>
    </main>
  )
}

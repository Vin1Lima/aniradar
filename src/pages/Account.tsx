import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAccount } from '../lib/account/AccountProvider'
import { TERMS_VERSION } from '../lib/legal'
import { UpdateStatus } from '../components/UpdateBanner'
import DubToggle from '../components/DubToggle'
import PartyToggle from '../components/PartyToggle'
import SkipToggle from '../components/SkipToggle'
import SubStyleSettings from '../components/SubStyleSettings'

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

function when(iso: string | null | undefined) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : dateFmt.format(d)
}

/** Minha conta: dados da conta e os direitos da LGPD (ver, corrigir, baixar e excluir). */
export default function Account() {
  const acc = useAccount()
  const account = acc.account
  const [name, setName] = useState(account?.name ?? '')
  const [email, setEmail] = useState(account?.email ?? '')
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (!account) return null

  async function run(what: string, fn: () => Promise<string | null>, ok: string) {
    setBusy(what)
    setMsg(null)
    const err = await fn()
    setBusy(null)
    setMsg(err ? { text: err, error: true } : { text: ok })
  }

  function saveName(e: FormEvent) {
    e.preventDefault()
    void run('nome', () => acc.updateName(name), 'Nome salvo.')
  }

  function saveEmail(e: FormEvent) {
    e.preventDefault()
    if (email.trim() === account!.email) return
    void run(
      'email',
      () => acc.changeEmail(email),
      `Mandamos um link para ${email.trim()}. O e-mail muda quando você abrir o link.`,
    )
  }

  async function download() {
    setBusy('baixar')
    setMsg(null)
    try {
      const data = await acc.exportData()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `vistream-meus-dados-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setMsg({ text: 'Arquivo com os seus dados gerado.' })
    } catch {
      setMsg({ text: 'Não deu para juntar os dados agora. Tente de novo.', error: true })
    } finally {
      setBusy(null)
    }
  }

  async function remove() {
    setBusy('excluir')
    setMsg(null)
    const err = await acc.deleteAccount()
    setBusy(null)
    if (err) setMsg({ text: err, error: true })
  }

  const created = when(account.createdAt)
  const offline = account.offline

  return (
    <div className="page account-page">
      <h1 className="page-title">Minha conta</h1>
      {msg && (
        <p className={msg.error ? 'account-msg account-msg-error' : 'account-msg'} role={msg.error ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}
      {offline && <p className="hint">Sem internet: as mudanças da conta ficam para quando a conexão voltar.</p>}

      <section className="account-section" aria-labelledby="conta-dados">
        <h2 id="conta-dados">Seus dados</h2>
        <form className="account-row" onSubmit={saveName}>
          <label className="login-field">
            Nome
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required />
          </label>
          <button className="btn" disabled={!!busy || offline || name.trim() === account.name}>
            {busy === 'nome' ? 'Salvando…' : 'Salvar nome'}
          </button>
        </form>
        <form className="account-row" onSubmit={saveEmail}>
          <label className="login-field">
            E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <button className="btn" disabled={!!busy || offline || email.trim() === account.email}>
            {busy === 'email' ? 'Enviando…' : 'Trocar e-mail'}
          </button>
        </form>
        <p className="hint">
          {created && <>Conta criada em {created}. </>}
          {account.termsVersion === TERMS_VERSION
            ? 'Você aceitou a versão atual dos Termos e da Política.'
            : 'Você ainda não aceitou a versão atual dos Termos e da Política.'}{' '}
          <Link to="/privacidade">Política de privacidade</Link> · <Link to="/termos">Termos de uso</Link>
        </p>
      </section>

      <section className="account-section" aria-labelledby="conta-preferencias">
        <h2 id="conta-preferencias">Preferências</h2>
        <DubToggle />
        <p className="hint">
          O app escolhe a versão dublada quando existe; no app do PC e no celular, o player começa no áudio em português.
          Sem dublagem, toca a melhor legendada.
        </p>
        <SkipToggle />
        <p className="hint">
          Vale também para recapitulações, no app do PC e no celular. Só pula quando os tempos são do mesmo vídeo; nos outros
          casos o botão aparece e você decide.
        </p>
        <SubStyleSettings />
        <PartyToggle />
      </section>

      <section className="account-section" aria-labelledby="conta-baixar">
        <h2 id="conta-baixar">Baixar meus dados</h2>
        <p>Um arquivo com tudo o que a conta guarda: nome, e-mail, lista, progresso, add-ons, feeds, preferências e o aceite dos termos.</p>
        <button className="btn" disabled={!!busy} onClick={() => void download()}>
          {busy === 'baixar' ? 'Juntando…' : 'Baixar meus dados'}
        </button>
      </section>

      <UpdateStatus />

      <section className="account-section account-danger" aria-labelledby="conta-excluir">
        <h2 id="conta-excluir">Excluir minha conta</h2>
        {!confirming ? (
          <>
            <p>Apaga a conta, a lista, o progresso, os add-ons e os feeds, no servidor e neste computador.</p>
            <button className="btn btn-danger" disabled={!!busy || offline} onClick={() => setConfirming(true)}>
              Excluir minha conta
            </button>
          </>
        ) : (
          <>
            <p>
              <strong>Isso não tem volta.</strong> A conta {account.email} e todos os dados dela somem agora. Se quiser uma cópia,
              baixe os seus dados antes.
            </p>
            <div className="account-actions">
              <button className="btn btn-danger" disabled={!!busy} onClick={() => void remove()}>
                {busy === 'excluir' ? 'Excluindo…' : 'Excluir de vez'}
              </button>
              <button className="btn" disabled={!!busy} onClick={() => setConfirming(false)}>
                Cancelar
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

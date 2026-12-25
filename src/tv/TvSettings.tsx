import { useEffect, useState } from 'react'
import DubToggle from '../components/DubToggle'
import SkipToggle from '../components/SkipToggle'
import SubStyleOptions from '../components/SubStyleOptions'
import { useAccount } from '../lib/account/AccountProvider'
import { addAddon, fetchManifest, loadAddons, TORRENTIO_MANIFEST } from '../lib/addons'
import { fontesHere } from '../lib/fontes'
import { canTorrent, desktop } from '../lib/desktop'
import { usePrefs, withSubStyle } from '../lib/prefs'
import { TvUpdateStatus } from './TvUpdate'

function Addons() {
  const [addons, setAddons] = useState(() => loadAddons(localStorage))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function add() {
    setBusy(true)
    setError(null)
    try {
      setAddons(addAddon(localStorage, await fetchManifest(TORRENTIO_MANIFEST)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui adicionar o Torrentio.')
    }
    setBusy(false)
  }
  return (
    <section>
      <h2 className="section-title">Add-ons</h2>
      <p>{addons.length ? addons.map((a) => a.name).join(', ') : 'Nenhum add-on ainda. Sem eles não há o que assistir.'}</p>
      <p className="hint">Para adicionar outros, use o ViStream no PC ou no celular com a mesma conta: eles aparecem aqui.</p>
      {!addons.some((a) => a.manifestUrl === TORRENTIO_MANIFEST) && (
        <button className="btn" disabled={busy} onClick={() => void add()}>
          {busy ? 'Adicionando…' : 'Adicionar o Torrentio'}
        </button>
      )}
      {/* animes dublados e legendados em vídeo direto: não precisa do serviço de torrent da TV */}
      {fontesHere(true)
        .filter((f) => !addons.some((a) => a.base === f.addon.base))
        .map((f) => (
        <button className="btn" key={f.addon.base} onClick={() => setAddons(addAddon(localStorage, f.addon))}>
          Adicionar o {f.addon.name}
        </button>
        ))}
      {error && <p className="hint">{error}</p>}
    </section>
  )
}

function Account() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!acc.account) return null
  const out = async (force: boolean) => {
    setBusy(true)
    setError(await acc.signOut(force))
    setBusy(false)
  }
  return (
    <section>
      <h2 className="section-title">Conta</h2>
      <p>
        {acc.account.name} · {acc.account.email}
      </p>
      <button className="btn" disabled={busy} onClick={() => void out(!!error)}>
        {busy ? 'Saindo…' : error ? 'Sair mesmo assim (perde o que não foi enviado)' : 'Sair da conta'}
      </button>
      {error && <p className="hint">{error}</p>}
    </section>
  )
}

function ThisTv() {
  const [state, setState] = useState('conferindo…')
  const [why, setWhy] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void desktop()
      ?.wake?.()
      .then((ok) => {
        if (!alive) return
        setWhy(ok ? null : (desktop()?.torrentProblem?.() ?? null))
        setState(ok ? 'funcionando' : canTorrent() ? 'não abriu agora; feche o ViStream e abra de novo' : 'esta TV não deixa (só vídeos diretos)')
      })
    return () => {
      alive = false
    }
  }, [])
  return (
    <section>
      <h2 className="section-title">Esta TV</h2>
      <p>Torrent: {state}</p>
      {why && <p className="hint">Motivo: {why}</p>}
      <TvUpdateStatus />
    </section>
  )
}

export default function TvSettings() {
  const [prefs, save] = usePrefs()
  return (
    <div className="page tv-settings">
      <h1 className="page-title">Ajustes</h1>
      <section>
        <h2 className="section-title">Vídeo</h2>
        <DubToggle />
        <SkipToggle />
      </section>
      <section>
        <h2 className="section-title">Legenda</h2>
        <SubStyleOptions value={prefs.sub ?? {}} onChange={(style) => save(withSubStyle(prefs, style))} />
      </section>
      <Addons />
      <Account />
      <ThisTv />
    </div>
  )
}

import { useState } from 'react'
import type { FormEvent } from 'react'
import { addAddon, fetchManifest, loadAddons, removeAddon } from '../lib/addons'
import type { Addon } from '../lib/addons'
import { useAccount } from '../lib/account/AccountProvider'
import { desktop } from '../lib/desktop'
import { FONTES } from '../lib/fontes'

/** Lista de add-ons do Stremio: colar o manifest.json para adicionar, × para tirar. */
export default function AddonManager() {
  const [addons, setAddons] = useState<Addon[]>(() => loadAddons(localStorage))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const acc = useAccount()
  const [defaultsMsg, setDefaultsMsg] = useState<string | null>(null)

  async function onUseDefaults() {
    setBusy(true)
    setDefaultsMsg(null)
    try {
      const n = await acc.applyDefaults()
      setAddons(loadAddons(localStorage))
      setDefaultsMsg(
        n === 0 ? 'Você já tem todos os add-ons padrão.' : `${n} ${n === 1 ? 'add-on adicionado' : 'add-ons adicionados'}.`,
      )
    } catch {
      setDefaultsMsg('Não deu para buscar os add-ons padrão. Confira a internet e tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!input.trim() || busy) return
    setBusy(true)
    setError(null)
    setAdded(null)
    try {
      const addon = await fetchManifest(input)
      setAddons(addAddon(localStorage, addon))
      setAdded(addon.name)
      setInput('')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Não consegui adicionar esse add-on.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="addons" aria-label="Add-ons do Stremio">
      <h2 className="section-title">Add-ons do Stremio</h2>
      <p className="hint">
        Cole o endereço do <code>manifest.json</code> de um add-on de torrents (por exemplo o do Torrentio, já com
        a sua configuração). As versões aparecem no botão “▶ Assistir” de cada episódio.
      </p>
      <form className="filters torrent-form" onSubmit={onSubmit}>
        <input
          type="url"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://…/manifest.json"
          aria-label="Endereço do manifest.json do add-on"
        />
        <button className="btn btn-primary" disabled={busy || !input.trim()}>
          {busy ? 'Conferindo…' : 'Adicionar'}
        </button>
      </form>
      {error && (
        <div className="error-box" role="alert">
          <p>{error}</p>
        </div>
      )}
      {added && <p className="hint">{added} adicionado.</p>}
      {/* sites que o próprio ViStream lê; no celular eles vêm pelas extensões ("Fontes em português") */}
      {desktop()?.platform !== 'android' && FONTES.some((f) => !addons.some((a) => a.base === f.addon.base)) && (
        <div className="hint addon-defaults" aria-label="Fontes em português">
          <p>Fontes em português, em vídeo direto (sem torrent). Valem no PC e na TV:</p>
          {FONTES.filter((f) => !addons.some((a) => a.base === f.addon.base)).map((f) => (
            <p key={f.addon.base}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setAddons(addAddon(localStorage, f.addon))
                  setAdded(f.addon.name)
                }}
              >
                Adicionar o {f.addon.name}
              </button>{' '}
              <span>{f.about}</span>
            </p>
          ))}
        </div>
      )}
      {acc.account && (
        <p className="hint addon-defaults">
          <button type="button" className="btn" disabled={busy} onClick={onUseDefaults}>
            Usar os add-ons padrão
          </button>
          {defaultsMsg && <span role="status">{defaultsMsg}</span>}
        </p>
      )}
      {addons.length > 0 && (
        <div className="chips" aria-label="Add-ons instalados">
          {addons.map((a) => (
            <span className="chip saved-feed" key={a.manifestUrl}>
              <span title={a.manifestUrl}>{a.name}</span>
              <button aria-label={`Remover ${a.name}`} onClick={() => setAddons(removeAddon(localStorage, a.manifestUrl))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

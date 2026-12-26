import { desktop } from '../lib/desktop'
import { usePrefs } from '../lib/prefs'

/** Mostra o botão "Assistir no Discord" no player. Só o app do PC tem a sala. */
export default function PartyToggle() {
  const [prefs, save] = usePrefs()
  if (!desktop()?.party) return null
  return (
    <>
      <label className="account-toggle">
        <input type="checkbox" checked={!!prefs.discord} onChange={(e) => save({ ...prefs, discord: e.target.checked })} />
        Assistir no Discord (em teste)
      </label>
      <p className="hint">
        Põe no player um botão para ver com amigos numa atividade do Discord. O vídeo sai deste PC, que precisa ter o
        cloudflared instalado.
      </p>
    </>
  )
}

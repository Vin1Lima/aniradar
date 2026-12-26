import { useState } from 'react'
import { desktop } from '../lib/desktop'
import { usePrefs } from '../lib/prefs'

const accounts = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/^https:\/\//, '') ?? ''
/** O Discord usa a primeira linha que serve: a "/" fica por último. Os caminhos são os de electron/party/site.ts. */
const MAPPINGS = [
  ['/conta', accounts],
  ['/sala/{subdomain}', '{subdomain}.trycloudflare.com'],
  ['/', 'vin1lima.github.io/aniradar/discord'],
]

/** Mostra o botão "Assistir com amigos" no player. Só o app do PC tem a sala. */
export default function PartyToggle() {
  const [prefs, save] = usePrefs()
  const [app, setApp] = useState(prefs.discordApp ?? '')
  // só na abertura: apagar o código para trocar não pode fechar o campo
  const [open] = useState(!!prefs.discordApp)
  if (!desktop()?.party) return null

  const change = (value: string) => {
    const id = value.trim()
    setApp(id)
    const { discordApp, ...rest } = prefs
    if (/^\d{17,20}$/.test(id)) save({ ...rest, discordApp: id })
    else if (discordApp) save(rest)
  }

  return (
    <>
      <label className="account-toggle">
        <input type="checkbox" checked={!!prefs.discord} onChange={(e) => save({ ...prefs, discord: e.target.checked })} />
        Assistir com amigos (em teste)
      </label>
      <p className="hint">
        Põe no player um botão que abre uma sala e dá um link: seus amigos assistem pelo navegador, sem instalar nada. O
        vídeo sai deste PC.
      </p>
      {prefs.discord && (
        <details className="party-setup" open={open}>
          <summary>Usar também pela atividade do Discord (opcional)</summary>
          <label className="login-field">
            Application ID do seu aplicativo no Discord
            <input inputMode="numeric" value={app} onChange={(e) => change(e.target.value)} placeholder="Só números" />
          </label>
          <p className="hint">
            Com ele, a atividade acha a sala sozinha. No portal do Discord, em Activities, URL Mappings, deixe estas linhas
            nesta ordem. É uma vez só.
          </p>
          <table>
            <thead>
              <tr>
                <th>Prefix</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {MAPPINGS.map(([prefix, target]) => (
                <tr key={prefix}>
                  <td>{prefix}</td>
                  <td>{target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  )
}

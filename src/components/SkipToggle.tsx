import { usePrefs } from '../lib/prefs'

/** Pular aberturas e recapitulações sem apertar o botão (fica salvo na conta). */
export default function SkipToggle() {
  const [prefs, save] = usePrefs()
  return (
    <label className="account-toggle">
      <input type="checkbox" checked={!!prefs.skipAuto} onChange={(e) => save({ ...prefs, skipAuto: e.target.checked })} />
      Pular aberturas sozinho
    </label>
  )
}

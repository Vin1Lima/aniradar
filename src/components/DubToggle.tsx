import { usePrefs } from '../lib/prefs'

/** Liga a preferência por versões dubladas e pelo áudio em português (fica salva na conta). */
export default function DubToggle() {
  const [prefs, save] = usePrefs()
  return (
    <label className="account-toggle">
      <input type="checkbox" checked={!!prefs.ptDub} onChange={(e) => save({ ...prefs, ptDub: e.target.checked })} />
      Preferir dublado em português
    </label>
  )
}

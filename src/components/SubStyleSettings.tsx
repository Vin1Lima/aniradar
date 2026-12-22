import type { CSSProperties } from 'react'
import { usePrefs, withSubStyle } from '../lib/prefs'
import type { SubStyle } from '../lib/subStyle'
import SubStyleOptions from './SubStyleOptions'

const SIZE = { small: '0.9rem', large: '1.45rem', huge: '1.8rem' }

const sample = (s: SubStyle): CSSProperties => ({
  color: s.color === 'yellow' ? '#ffe94a' : '#ffffff',
  fontSize: s.size ? SIZE[s.size] : '1.12rem',
  ...(s.back ? { backgroundColor: s.back === 'solid' ? 'rgb(0, 0, 0)' : 'rgba(0, 0, 0, 0.6)', textShadow: 'none' } : {}),
})

/** Aparência da legenda, em Minha conta, com uma amostra. */
export default function SubStyleSettings() {
  const [prefs, save] = usePrefs()
  const style = prefs.sub ?? {}
  return (
    <fieldset className="sub-settings">
      <legend>Legenda</legend>
      <SubStyleOptions value={style} onChange={(next) => save(withSubStyle(prefs, next))} />
      <div className={`sub-sample${style.raised ? ' sub-raised' : ''}`} aria-hidden="true">
        <span style={sample(style)}>Assim a legenda vai aparecer.</span>
      </div>
      <p className="hint">
        Vale no app do PC e no celular. No celular, a mudança aparece no próximo vídeo; sem nenhuma escolha, fica a aparência
        de legenda do Android.
      </p>
    </fieldset>
  )
}

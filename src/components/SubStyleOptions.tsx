import type { SubStyle } from '../lib/subStyle'

type Choice<K extends keyof SubStyle> = [label: string, value: SubStyle[K]]
interface Group<K extends keyof SubStyle = keyof SubStyle> {
  key: K
  name: string
  choices: Choice<K>[]
}

// a primeira escolha de cada grupo é o padrão
const GROUPS: Group[] = [
  { key: 'size', name: 'Tamanho', choices: [['Normal', undefined], ['Pequena', 'small'], ['Grande', 'large'], ['Muito grande', 'huge']] },
  { key: 'color', name: 'Cor', choices: [['Branca', undefined], ['Amarela', 'yellow']] },
  { key: 'back', name: 'Fundo', choices: [['Sem fundo', undefined], ['Escuro', 'shade'], ['Preto', 'solid']] },
  { key: 'raised', name: 'Altura', choices: [['Embaixo', undefined], ['Mais alta', true]] },
  { key: 'force', name: 'Legendas com estilo próprio', choices: [['Manter o estilo delas', undefined], ['Usar a minha escolha', true]] },
]

interface Props {
  value: SubStyle
  onChange: (next: SubStyle) => void
}

/** Os botões da aparência da legenda, no player do PC e em Minha conta. */
export default function SubStyleOptions({ value, onChange }: Props) {
  const choose = (key: keyof SubStyle, v: SubStyle[keyof SubStyle]) => {
    const next: Record<string, unknown> = { ...value, [key]: v }
    if (v === undefined) delete next[key]
    onChange(next as SubStyle)
  }
  return (
    <div className="sub-options">
      {GROUPS.map((g) => (
        <div key={g.key} role="group" aria-label={g.name} className="sub-group">
          <span aria-hidden="true">{g.name}</span>
          <div>
            {g.choices.map(([label, v]) => (
              <button key={label} type="button" className="vp-chip" aria-pressed={value[g.key] === v} onClick={() => choose(g.key, v)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="sub-hint">
        Muitos animes trazem a legenda já com cores e posição. Com a sua escolha nelas, algum letreiro pode ficar fora do lugar.
      </p>
    </div>
  )
}

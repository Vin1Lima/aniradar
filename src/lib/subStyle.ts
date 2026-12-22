// Aparência da legenda: a escolha da pessoa e como ela vira ajustes do mpv.

/** O que falta é o padrão: tamanho normal, branca, sem fundo, embaixo. */
export interface SubStyle {
  size?: 'small' | 'large' | 'huge'
  color?: 'yellow'
  back?: 'shade' | 'solid'
  /** mais longe da borda de baixo */
  raised?: true
  /** vale também nas legendas com estilo próprio (ASS) */
  force?: true
}

const SCALE = { small: 0.8, large: 1.3, huge: 1.6 }
/** #AARRGGBB, como o mpv escreve */
const BACK = { shade: '#99000000', solid: '#FF000000' }

/** Só os valores que existem; {} se nada serve. */
export function cleanSubStyle(v: unknown): SubStyle {
  if (!v || typeof v !== 'object') return {}
  const { size, color, back, raised, force } = v as Record<string, unknown>
  return {
    ...(size === 'small' || size === 'large' || size === 'huge' ? { size } : {}),
    ...(color === 'yellow' ? { color } : {}),
    ...(back === 'shade' || back === 'solid' ? { back } : {}),
    ...(raised === true ? { raised } : {}),
    ...(force === true ? { force } : {}),
  }
}

/** Todos os ajustes do mpv, com o padrão dele (lido do mpv 0.42) onde nada foi escolhido. */
export function mpvSubProps(s: SubStyle): [name: string, value: string | number][] {
  return [
    ['sub-scale', s.size ? SCALE[s.size] : 1],
    ['sub-color', s.color === 'yellow' ? '#FFFFE94A' : '#FFFFFFFF'],
    ['sub-border-style', s.back ? 'background-box' : 'outline-and-shadow'],
    ['sub-back-color', s.back ? BACK[s.back] : '#AF000000'],
    // com fundo, é a folga entre o texto e a borda da caixa
    ['sub-shadow-offset', s.back ? 4 : 0],
    ['sub-pos', s.raised ? 88 : 100],
    ['sub-ass-override', s.force ? 'force' : 'scale'],
  ]
}

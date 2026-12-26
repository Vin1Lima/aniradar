// "Assistir no Discord": o que a janela do player sabe da sala aberta pelo app do PC.

export interface PartyState {
  status: 'off' | 'starting' | 'on' | 'error'
  /** só o nome, sem https:// (é assim que o portal do Discord pede) */
  address?: string
  /** pessoas com a Atividade aberta agora */
  viewers: number
  /** o vídeo que vai para elas; "slow": a conversão não alcança o player */
  video: 'none' | 'preparing' | 'ready' | 'slow' | 'failed'
  message?: string
  /** a atividade já sabe achar esta sala (endereço fixo); false: não deu para avisar */
  fixed?: boolean
  /** números das atividades que esperam a permissão para entrar */
  asking?: number[]
}

export const PARTY_OFF: PartyState = { status: 'off', viewers: 0, video: 'none' }

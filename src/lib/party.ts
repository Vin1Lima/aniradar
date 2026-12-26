// "Assistir com amigos": o que a janela do player sabe da sala aberta pelo app do PC.

export interface PartyState {
  status: 'off' | 'starting' | 'on' | 'error'
  /** só o nome, sem https:// */
  address?: string
  /** o link inteiro dos convidados, com a chave da sala: quem tem, entra */
  link?: string
  /** pessoas com a página ou a atividade aberta agora */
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

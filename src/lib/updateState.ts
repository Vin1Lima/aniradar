// Estado da atualização automática do app de desktop (compartilhado entre o processo principal e a tela).

export interface UpdateState {
  status: 'disabled' | 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error'
  /** versão instalada */
  current: string
  /** versão nova encontrada */
  version?: string
  percent?: number
  checkedAt?: number
  error?: string
}

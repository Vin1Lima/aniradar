// O que o player da TV precisa de quem mostra o vídeo: o AVPlay da Samsung ou, para testar no PC, o do navegador.

export interface VideoTrack {
  index: number
  lang?: string
  /** aac, ac3, eac3, dts… */
  codec?: string
  selected: boolean
}

export interface VideoEvents {
  /** pronto para tocar; duração em segundos (null: o arquivo não diz) */
  ready(duration: number | null): void
  time(seconds: number): void
  /** 0 a 100 enquanto enche; null quando voltou a tocar */
  buffering(percent: number | null): void
  /** o último pulo pedido terminou */
  seeked(): void
  ended(): void
  error(message: string): void
  /** legenda de dentro do arquivo, lida pelo próprio aparelho */
  text(text: string, seconds: number): void
}

export interface Video {
  /** [ua]: como se apresentar ao servidor do vídeo; sem isso, do jeito do aparelho */
  open(url: string, start: number | undefined, on: VideoEvents, ua?: string): void
  play(): void
  pause(): void
  seek(to: number): void
  audio(): VideoTrack[]
  texts(): VideoTrack[]
  setAudio(index: number): void
  setText(index: number | null): void
  /** o app saiu da tela (tecla Home): a TV exige soltar o vídeo */
  suspend(): void
  resume(): void
  close(): void
}

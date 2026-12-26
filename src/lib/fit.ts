// Quanto da tela a imagem ocupa. Em tela larga (21:9, 32:9) um vídeo 16:9 deixa faixas dos lados, e um filme de
// cinema gravado em 16:9 fica com faixas em toda a volta: ampliar corta um pouco da borda e usa a tela.

export type Fit = 'whole' | 'wide' | 'fill'

export const FITS: Fit[] = ['whole', 'wide', 'fill']
export const FIT_LABEL: Record<Fit, string> = {
  whole: 'Imagem inteira',
  wide: 'Imagem ampliada',
  fill: 'Imagem na tela toda',
}

/** O bastante para um vídeo 16:9 encher uma tela 21:9. Mais que isso (32:9, série em 4:3) cortaria demais. */
const MAX_ZOOM = 1.35

export const cleanFit = (v: unknown): Fit => (v === 'wide' || v === 'fill' ? v : 'whole')
export const nextFit = (fit: Fit): Fit => FITS[(FITS.indexOf(fit) + 1) % FITS.length]

/** Quanto falta ampliar para as faixas sumirem; 1: não há faixas. As duas proporções são largura ÷ altura. */
const zoomToFill = (screen: number, video: number) => Math.max(screen / video, video / screen)

export const hasBars = (screen: number, video: number) => zoomToFill(screen, video) > 1.02

/** O "panscan" do mpv: 0 mostra tudo, 1 some com as faixas. */
export function panscan(fit: Fit, screen: number, video: number): number {
  if (fit === 'whole' || !hasBars(screen, video)) return 0
  const full = zoomToFill(screen, video)
  const zoom = Math.min(full, MAX_ZOOM)
  const wanted = fit === 'fill' ? zoom : 1 + (zoom - 1) / 2
  return Math.round(((wanted - 1) / (full - 1)) * 1000) / 1000
}

/** Só neste aparelho, e não na conta: depende da tela. */
export const FIT_KEY = 'aniradar:imagem:v1'

export function readFit(storage: Storage): Fit {
  try {
    return cleanFit(storage.getItem(FIT_KEY))
  } catch {
    return 'whole'
  }
}

export function saveFit(storage: Storage, fit: Fit): void {
  try {
    storage.setItem(FIT_KEY, fit)
  } catch {
    // armazenamento cheio ou bloqueado: vale só neste vídeo
  }
}

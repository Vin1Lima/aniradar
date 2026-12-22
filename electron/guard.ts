// O que o processo principal aceita da página, dos add-ons e dos sites embutidos.

const APP_ORIGIN = 'app://aniradar'

/**
 * Endereço que o mpv pode abrir: só http e https. Os add-ons são de terceiros, e o mpv também abre
 * arquivos do computador, pastas de rede (que mandam a senha do Windows) e protocolos próprios.
 */
export function playableUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

/** A página é do próprio app (ou do "npm run dev", quando ele roda do código)? */
export function isAppUrl(url: string | undefined, devUrl?: string): boolean {
  if (!url) return false
  if (url.startsWith(`${APP_ORIGIN}/`)) return true
  if (!devUrl) return false
  try {
    return new URL(url).origin === new URL(devUrl).origin
  } catch {
    return false
  }
}

/** Permissões do navegador: tela cheia (trailers) e copiar texto. Câmera, microfone, local e o resto, não. */
export function allowPermission(permission: string): boolean {
  return permission === 'fullscreen' || permission === 'clipboard-sanitized-write'
}

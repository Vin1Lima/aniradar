import type { ByteRange } from './types.ts'

export const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
]

/** null = sem Range (mandar tudo); 'invalid' = responder 416 */
export function parseRange(header: string | undefined, size: number): ByteRange | 'invalid' | null {
  if (!header) return null
  const m = header.trim().match(/^bytes=(\d*)-(\d*)$/)
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid'
  if (m[1] === '') {
    const suffix = Number(m[2])
    if (suffix === 0 || size === 0) return 'invalid'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(m[1])
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start >= size || start > end) return 'invalid'
  return { start, end }
}

export function isAllowed(
  req: { method: string; path: string; host?: string; origin?: string },
  cfg: { port: number; origins: string[] },
): boolean {
  if (req.host !== `127.0.0.1:${cfg.port}` && req.host !== `localhost:${cfg.port}`) return false
  if (req.origin !== undefined) return cfg.origins.includes(req.origin)
  // Sem Origin só passa o que o <video> pede (/stream) e o /status. O resto exige a origem do app:
  // senão uma página qualquer poderia mandar o ajudante buscar endereços com um simples <img>.
  const isRead = req.method === 'GET' || req.method === 'HEAD'
  return isRead && (req.path === '/status' || req.path.startsWith('/stream/'))
}

const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  ogv: 'video/ogg',
}

function extension(name: string) {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

export function isVideoFile(name: string): boolean {
  return extension(name) in VIDEO_TYPES
}

export function contentType(name: string): string {
  return VIDEO_TYPES[extension(name)] ?? 'application/octet-stream'
}

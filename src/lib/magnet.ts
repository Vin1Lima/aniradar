export interface Magnet {
  /** 40 caracteres hexadecimais, em minúsculas */
  infoHash: string
  name?: string
  trackers: string[]
}

const HEX = /^[0-9a-f]{40}$/i
const BASE32 = /^[a-z2-7]{32}$/i
const B32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'

function base32ToHex(text: string): string {
  let bits = ''
  for (const ch of text.toLowerCase()) {
    bits += B32_ALPHABET.indexOf(ch).toString(2).padStart(5, '0')
  }
  let hex = ''
  for (let i = 0; i + 4 <= bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
  return hex
}

export function normalizeInfoHash(text: string): string | null {
  const t = text.trim()
  if (HEX.test(t)) return t.toLowerCase()
  if (BASE32.test(t)) return base32ToHex(t)
  return null
}

export function parseMagnet(text: string): Magnet | null {
  const t = text.trim()
  if (!/^magnet:\?/i.test(t)) return null
  const params = new URLSearchParams(t.slice(t.indexOf('?') + 1))
  let infoHash: string | null = null
  for (const xt of params.getAll('xt')) {
    const m = xt.match(/^urn:btih:(.+)$/i)
    if (m) infoHash = normalizeInfoHash(m[1])
    if (infoHash) break
  }
  if (!infoHash) return null
  const magnet: Magnet = { infoHash, trackers: params.getAll('tr').filter(Boolean) }
  const name = params.get('dn')
  if (name) magnet.name = name
  return magnet
}

export function buildMagnet(infoHash: string, name?: string, trackers: string[] = []): string {
  const hash = normalizeInfoHash(infoHash) ?? infoHash.trim().toLowerCase()
  const tr = trackers.map((t) => `&tr=${encodeURIComponent(t)}`).join('')
  return `magnet:?xt=urn:btih:${hash}${name ? `&dn=${encodeURIComponent(name)}` : ''}${tr}`
}

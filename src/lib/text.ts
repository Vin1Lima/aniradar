const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#039;': "'",
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': ' ',
}

export function cleanDescription(text: string | null): string {
  if (!text) return 'Sem sinopse.'
  const cleaned = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|quot|#0?39|lt|gt|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[ \t]*\n\s*\n\s*/g, '\n\n')
    .trim()
  return cleaned || 'Sem sinopse.'
}

export function displayTitle(t: {
  english: string | null
  romaji: string | null
  native?: string | null
}): string {
  return t.english || t.romaji || t.native || 'Sem título'
}

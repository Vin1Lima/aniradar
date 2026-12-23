// Separa os animes de uma mesma franquia. Os add-ons procuram pelo nome e às vezes devolvem a
// continuação: para o episódio 1 do Bleach (2004) vem também "BLEACH: Sennen Kessen-hen - 01" (2022).
import { norm } from './match'

/** Como no match, mas sem hífens: "Kessen-hen" e "Kessen Hen" são o mesmo nome. */
const plain = (text: string) => ` ${norm(text).replace(/[-~]+/g, ' ').replace(/\s+/g, ' ').trim()} `

export const VIDEO = /\.(mkv|mp4|avi|webm|m4v|ts|ogm|mpg|wmv|rmvb|flv|mov)\s*$/i
/** o que o nome do parente tem a mais e não prova nada: um número (seria o episódio) ou "TV" */
const WEAK = /^(?:\d{1,3}|(?:the )?tv)$/

interface Relative {
  name: string
  /** o que ele tem a mais que o nome do anime */
  extra: string
}

/** Os nomes da franquia que são o nome do anime e mais alguma coisa ("Bleach" → "Bleach TYBW"). */
function longerNames(names: string[], family: string[]): { own: string[]; relatives: Relative[] } {
  const usable = (list: string[]) => [...new Set(list.map(plain))].filter((n) => n.trim().length >= 3)
  const own = usable(names)
  const relatives = usable(family).flatMap((name): Relative[] => {
    if (own.some((o) => o.includes(name))) return []
    const base = own.filter((o) => name.includes(o)).sort((a, b) => b.length - a.length)[0]
    if (!base) return []
    const extra = name.replace(base, ' ').trim()
    return WEAK.test(extra) ? [] : [{ name, extra }]
  })
  return { own, relatives: relatives.sort((a, b) => b.name.length - a.name.length) }
}

/** "ONE PIECE 2023 S01E01": o nome, um ano bem depois do ano do anime e a 1ª temporada. */
const newerSeries = (text: string, own: string[], year: number) =>
  own.some((o) => {
    const at = text.indexOf(o)
    const m = at < 0 ? null : text.slice(at + o.length - 1).match(/^ ((?:19|20)\d\d) s0?1(?: |e)/)
    return !!m && Number(m[1]) > year + 1
  })

/**
 * O texto de uma versão (título e linhas do add-on) diz que ela é de outro anime da franquia?
 * Quem decide é o nome do arquivo; se ele não diz de que anime é, a pasta e depois o título do
 * torrent, que num pacote pode citar vários ("Dragon Ball / Z / GT"). Na dúvida, não. Com `year` (o
 * ano do anime), também a 1ª temporada de uma série bem mais nova de mesmo nome.
 */
export function isOtherAnime(lines: string[], names: string[], family: string[], year?: number | null): boolean {
  const { own, relatives } = longerNames(names, family)
  if (lines.length === 0) return false
  if (year && lines.some((l) => newerSeries(plain(l), own, year))) return true
  if (relatives.length === 0) return false
  const file = [...lines].reverse().find((l) => VIDEO.test(l)) ?? lines[0]
  const places = [...file.split('/').reverse(), ...(file === lines[0] ? [] : lines[0].split(/[/|+&,]/))].map(plain)
  for (const [i, place] of places.entries()) {
    const hasOwn = own.some((o) => place.includes(o))
    let rest = place
    for (const r of relatives) rest = rest.replaceAll(r.name, ' | ')
    if (rest !== place) return !own.some((o) => rest.includes(o))
    // "Bleach S17E01 Thousand-Year Blood War": o nome do parente vem partido
    // (se a parte a mais também é nome deste anime, como "Fullmetal Alchemist", não prova nada)
    const split = (r: Relative) =>
      r.extra.length >= 12 && r.extra.includes(' ') && place.includes(` ${r.extra} `) && !own.some((o) => o.includes(` ${r.extra} `))
    if (i === 0 && hasOwn && relatives.some(split)) {
      return true
    }
    if (hasOwn) return false
  }
  return false
}

const EXTRAS = /\b(?:nc ?(?:op|ed)|creditless|menus?|extras?|specials?|sample|trailers?|pv)\b|特典/i

/** Temporada e episódio que o nome de um arquivo diz; null se não diz. */
function numberIn(fileName: string): { season: number | null; episode: number } | null {
  const base = fileName.split('/').pop()!.replace(VIDEO, ' ')
  // sem os colchetes (grupo, resolução, código); se o número só está neles, com eles
  for (const text of [base.replace(/\[[^\]]*\]|\([^)]*\)/g, ' '), base]) {
    const t = norm(text)
    let m = t.match(/\b[st](\d{1,2}) ?e(\d{1,4})(?:v\d)?\b/) ?? t.match(/ (\d{1,2})x(\d{2,3})(?= )/)
    if (m) return { season: Number(m[1]), episode: Number(m[2]) }
    m =
      t.match(/ - (\d{1,4})(?:v\d)?(?= )/) ??
      t.match(/ (?:e|ep|episode|episodio) ?(\d{1,4})(?:v\d)?(?= )/) ??
      t.match(/ (\d{1,4})(?:v\d)?(?= )/)
    if (m) return { season: null, episode: Number(m[1]) }
  }
  return null
}

/**
 * Num pacote sem indicação do add-on (a Erai-raws não diz qual arquivo é), o vídeo que é o episódio.
 * null se nenhum nome diz esse número.
 */
export function episodeFile<T extends { name: string; length: number }>(
  videos: T[],
  episode: number,
  names: string[],
  family: string[],
): T | null {
  const found = videos.flatMap((file) => {
    const n = numberIn(file.name)
    if (n?.episode !== episode || EXTRAS.test(file.name) || isOtherAnime([file.name], names, family)) return []
    return [{ file, season: n.season ?? 1 }]
  })
  found.sort((a, b) => a.season - b.season || b.file.length - a.file.length)
  return found[0]?.file ?? null
}

/** O mesmo para séries, em que o pacote costuma trazer várias temporadas: valem as duas, temporada e episódio. */
export function seasonFile<T extends { name: string; length: number }>(videos: T[], season: number, episode: number): T | null {
  const found = videos.filter((file) => {
    const n = numberIn(file.name)
    return n?.episode === episode && (n.season === null || n.season === season) && !EXTRAS.test(file.name)
  })
  // "S01E02" diz mais que um "02" solto
  const says = (f: T) => Number(numberIn(f.name)!.season !== null)
  return found.sort((a, b) => says(b) - says(a) || b.length - a.length)[0] ?? null
}

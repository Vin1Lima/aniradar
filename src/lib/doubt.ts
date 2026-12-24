// Aponta as versões que parecem não ser o episódio pedido: extras no lugar do episódio, outra
// temporada, reedição de fãs. Elas não somem: vão para o fim da fila (se a suspeita estiver errada,
// a versão continua lá para escolher).
import { VIDEO } from './franchise'

/** Minúsculas, sem acentos, só letras (de qualquer alfabeto) e números, com espaço nas pontas. */
const words = (text: string) =>
  ` ${text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `

const FAN_EDIT = / one pace /
/** nome de arquivo de extra: "OVA 1", "S00E01", "Special 01", "NCOP" */
const EXTRA_FILE =
  / (?:(?:ova|oad|oav)s? ?\d*|s0+ ?e\d+|(?:specials?|sp|movie) ?\d{1,3}|extras|nc ?(?:op|ed) ?\d*|making of)(?= )/
/** pasta só de extras: "Specials", "SPs", "OVA [台]" */
const EXTRA_FOLDER = / (?:ovas?|oads?|oavs?|specials?|sps?|extras?|bonus|featurettes|特典)(?= )/
const OVA = / (?:ova|oad|oav)s?(?= )/
/** o pacote traz também a série, então falar em OVA não prova nada */
const WHOLE_SERIES =
  /[+&]| (?:tv|series|complete|completo|completa|collection|batch|s\d{1,2}|seasons?|temporadas?)(?= )|\d+ ?[-~] ?\d{2,}/

/** Título do torrent, pastas (de fora para dentro) e nome do arquivo. */
function split(lines: string[]) {
  const title = lines[0] ?? ''
  const path = [...lines].reverse().find((l) => VIDEO.test(l))
  // o add-on não disse o arquivo: só dá para ler o título, que pode ser de um pacote
  if (!path) return { title, folders: [], file: title, pack: WHOLE_SERIES.test(title) || WHOLE_SERIES.test(words(title)) }
  const parts = path.replace(VIDEO, ' ').split('/')
  return { title, folders: parts.slice(0, -1), file: parts[parts.length - 1], pack: false }
}

const inNames = (names: string[], re: RegExp) => names.some((n) => re.test(words(n)))

function isExtra({ folders, file, pack }: ReturnType<typeof split>, names: string[]): boolean {
  // "Special A", "Law & Order: Special Victims Unit": a palavra é do nome
  if (inNames(names, EXTRA_FOLDER) || inNames(names, EXTRA_FILE)) return false
  return (
    (!pack && EXTRA_FILE.test(words(file))) ||
    folders.some((f) => EXTRA_FOLDER.test(words(f)) && !WHOLE_SERIES.test(f) && !WHOLE_SERIES.test(words(f)))
  )
}

/** Num episódio de anime (nunca em filme ou OVA), por que esta versão parece ser outra coisa. */
export function animeDoubt(lines: string[], names: string[]): string | undefined {
  if (lines.length === 0) return undefined
  const parts = split(lines)
  if (FAN_EDIT.test(words(`${parts.title} ${parts.file}`)) && !inNames(names, FAN_EDIT)) return 'reedição feita por fãs'
  if (isExtra(parts, names)) return 'parece ser um extra'
  const title = words(parts.title)
  if (OVA.test(title) && !inNames(names, OVA) && !WHOLE_SERIES.test(parts.title) && !WHOLE_SERIES.test(title)) {
    return 'parece ser um extra'
  }
  return undefined
}

/** "S01E07", "2x05", "T02E01", "Cap.401": o episódio (ou o intervalo) que um nome diz com todas as letras. */
function episodeIn(text: string): { season: number; from: number; to: number } | null {
  // o segundo "e" é o cirílico, que aparece em nomes russos
  const m =
    text.match(/ [st](\d{1,2}) ?[eе]p? ?(\d{1,3})(?: ?[eе]? ?(\d{1,3}))?(?= )/) ??
    text.match(/ (?:s|so)?(\d{1,2})x(\d{1,3})(?= )/) ??
    text.match(/ cap (\d{1,2})(\d\d)(?= )/)
  if (!m) return null
  const from = Number(m[2])
  return { season: Number(m[1]), from, to: Math.max(from, Number(m[3] ?? 0)) }
}

const SEASON = 'season|temporada|temp|stagione|saison|sezon|seizoen|сезон'
// sem "olhar para trás" na expressão: os navegadores das TVs Samsung de 2017 e 2018 não entendem
const SEASON_FIRST = new RegExp(` (?:s|t|(?:${SEASON}) ?)(\\d{1,2})(?= )(?! \\d{1,2} )`, 'g')
/** o primeiro grupo é outro número logo antes ("1 2 3 temporada"): aí o nome cita várias */
const SEASON_LAST = new RegExp(`( \\d{1,2})? (\\d{1,2})[ao]? (?:${SEASON})(?= )`, 'g')
const SEASON_ANY = new RegExp(` (?:s|t|(?:${SEASON}) ?)\\d{1,2}(?= )| \\d{1,2}[ao]? (?:${SEASON})(?= )`)

/** A temporada que um nome diz; null se não diz ou se cita várias ("S01-05", "Season 1 2 3"). */
function seasonIn(text: string): number | null {
  if (!SEASON_ANY.test(text)) return null
  const found = new Set([
    ...[...text.matchAll(SEASON_FIRST)].map((m) => Number(m[1])),
    ...[...text.matchAll(SEASON_LAST)].filter((m) => !m[1]).map((m) => Number(m[2])),
  ])
  return found.size === 1 ? [...found][0] : null
}

/** Num episódio de série, por que esta versão parece ser outro. */
export function titleDoubt(lines: string[], name: string, season: number, episode: number): string | undefined {
  // os especiais não têm numeração que se confira
  if (lines.length === 0 || season < 1) return undefined
  const parts = split(lines)
  if (isExtra(parts, [name])) return 'parece ser um extra'
  const places = [parts.file, ...[...parts.folders].reverse(), parts.title].map(words)
  const said = episodeIn(places[0])
  if (said) {
    return said.season === season && said.from <= episode && episode <= said.to ? undefined : 'parece ser outro episódio'
  }
  for (const place of places) {
    const s = seasonIn(place)
    if (s !== null) return s === season ? undefined : 'parece ser de outra temporada'
  }
  return undefined
}

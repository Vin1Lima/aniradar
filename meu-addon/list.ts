// A lista de torrents do seu site (veja torrents.exemplo.json): cada item diz de que filme ou
// episódio é, pelo número do IMDb, do MyAnimeList ou do Kitsu, e onde está o torrent.

export interface Item {
  title: string
  /** magnet ou endereço http(s) de um .torrent */
  link: string
  /** caminhos em que ele responde: "movie/tt123", "series/tt123:1:2", "series/mal:1:2" */
  ids: string[]
  /** posição do vídeo dentro do torrent, a partir de 0 (em pacotes) */
  file?: number
  seeds?: number
  size?: string
}

export interface List {
  name: string
  items: Item[]
  /** itens que ficaram de fora, e por quê */
  problems: string[]
  /** quantos o filtro "só dublados" tirou */
  notDubbed: number
}

const whole = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min
const DUBBED = /(?<!\p{L})(?:dublad[oa]s?|nacional)(?!\p{L})/iu
/** as mesmas regras do ViStream: "dual audio" ou "dub" só contam com a marca de português, fora da legenda */
const TWO_AUDIOS = /\b(?:dual|multi)[- ]?[aá]udio|\bdub(?:bed)?\b/i
const PT_MARK = /\b(?:pt-?br)\b|portugu[eê]s|🇧🇷/i
const SUBS_TALK = /multi[- ]?subs?|\bsubs?\b|softsub|legenda/i
const saysDubbed = (title: string) =>
  DUBBED.test(title) || (TWO_AUDIOS.test(title) && PT_MARK.test(title) && !SUBS_TALK.test(title))

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function readItem(raw: unknown): Item | string {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const title = text(r.titulo)
  if (!title) return 'falta o "titulo".'
  const link = text(r.link)
  if (!/^(?:magnet:\?|https?:\/\/)/i.test(link)) return 'falta o "link" (magnet ou endereço http do .torrent).'

  const { temporada: season, episodio: episode } = r
  if (episode !== undefined && !whole(episode, 1)) return '"episodio" precisa ser um número, a partir de 1.'
  if (season !== undefined && (!whole(season, 0) || episode === undefined)) return '"temporada" precisa vir com "episodio".'

  const ids: string[] = []
  const imdb = text(r.imdb)
  if (imdb) {
    if (!/^tt\d+$/.test(imdb)) return '"imdb" precisa ser como "tt0063350".'
    // anime pode ter só o episódio, junto do MyAnimeList; pelo IMDb a temporada é obrigatória
    if (episode === undefined) ids.push(`movie/${imdb}`)
    else if (season !== undefined) ids.push(`series/${imdb}:${season}:${episode}`)
    else if (r.mal === undefined && r.kitsu === undefined) return 'pelo IMDb, o episódio precisa da "temporada".'
  }
  for (const key of ['mal', 'kitsu'] as const) {
    if (r[key] === undefined) continue
    if (!whole(r[key], 1)) return `"${key}" precisa ser um número.`
    ids.push(episode === undefined ? `movie/${key}:${r[key]}` : `series/${key}:${r[key]}:${episode}`)
  }
  if (ids.length === 0) return 'falta dizer de que vídeo é: "imdb", "mal" ou "kitsu".'

  return {
    title,
    link,
    ids,
    ...(whole(r.arquivo, 0) ? { file: r.arquivo } : {}),
    ...(whole(r.seeds, 0) ? { seeds: r.seeds } : {}),
    ...(text(r.tamanho) ? { size: text(r.tamanho) } : {}),
  }
}

export function readList(json: string, { onlyDubbed = false } = {}): List {
  if (/^\s*</.test(json)) throw new Error('O link abre uma página do site, não a lista em JSON.')
  let data: { nome?: unknown; torrents?: unknown } | null
  try {
    // o Bloco de Notas pode gravar uma marca invisível no começo
    data = JSON.parse(json.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('A lista não é um JSON válido (confira vírgulas e aspas).')
  }
  if (!Array.isArray(data?.torrents)) throw new Error('A lista precisa ter "torrents": [ … ].')
  const items: Item[] = []
  const problems: string[] = []
  let notDubbed = 0
  data.torrents.forEach((raw: unknown, i) => {
    const item = readItem(raw)
    if (typeof item !== 'string') {
      const flag = (raw as { dublado?: unknown }).dublado
      const dubbed = typeof flag === 'boolean' ? flag : saysDubbed(item.title)
      if (onlyDubbed && !dubbed) notDubbed++
      // o ViStream reconhece o dublado pelo título
      else items.push(flag === true && !saysDubbed(item.title) ? { ...item, title: `${item.title} Dublado` } : item)
      return
    }
    const title = text((raw as { titulo?: unknown } | null)?.titulo)
    problems.push(`Item ${i + 1}${title ? ` (${title})` : ''}: ${item}`)
  })
  return { name: text(data.nome) || 'Meu Site', items, problems, notDubbed }
}

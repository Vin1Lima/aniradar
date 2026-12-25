// Dá uma nota a cada versão de um episódio para o app escolher sozinho a melhor para assistir.
// O que mais pesa: ter seeds (sem isso o vídeo nem começa) e legenda em português.
import { formatBytes } from './feed'
import type { Version } from './versions'

export interface RankContext {
  /** no app de desktop o mpv toca qualquer formato; no site, o navegador não toca HEVC nem AV1 */
  desktop: boolean
  /** TV Samsung: o player dela não toca alguns formatos de som e de vídeo */
  tv?: boolean
  /** a pessoa ligou "Preferir dublado em português" */
  preferDub?: boolean
}

export interface Traits {
  resolution: number | null
  codec: 'avc' | 'hevc' | 'av1' | null
  ptbr: boolean
  /** áudio em português (dublado/nacional) */
  ptDub: boolean
  /** o nome só diz "MULTi", mas o grupo quase sempre inclui o português */
  maybePtDub: boolean
  /** o texto fala em legenda (então o português é de legenda) */
  subs: boolean
  multiSubs: boolean
  dualAudio: boolean
  pack: boolean
  remux: boolean
}

export interface Ranked {
  version: Version
  score: number
  /** o que pesou a favor ou contra, em palavras */
  reasons: string[]
}

const GB = 1024 ** 3
/** a mais para a dublada quando a pessoa prefere dublado: supera resolução e seeds parecidos, mas
 * não "sem seeds", arquivo enorme ou formato que o aparelho não toca */
const PREFER_DUB_BONUS = 25
/** o provável fica entre o legendado e o dublado certo */
const MAYBE_DUB_BONUS = 18
/** dois áudios ou dublagem, sem dizer o idioma ("Dual" sozinho pode ser nome de filme: só com "5.1") */
const DUBBISH = /\bdual[- ]?(audio|áudio)|\bdual\b[ .-]*\d\.\d|\bdub(bed)?\b|\bmulti[- ]?(audio|áudio)/i
/** marca de português do Brasil (🇵🇹 e "Portuguese" ficam de fora: em anime costuma ser só a legenda) */
const PT_MARK = /\b(pt-?br|ptbr)\b|portugu[eê]s\b|🇧🇷/i
/** o texto fala de legendas: aí o português de PT_MARK é da legenda, não do áudio */
const SUBS_TALK = /multi[- ]?subs?|\bsubs?\b|\besubs?\b|softsub|legenda/i

/** grupos brasileiros de anime: com "DUAL" no nome, os áudios são sempre japonês e português */
const BR_GROUP = /^\s*\[(anitsu|wf)\]/i
/** só marcas de áudio: "PT-BR", "JAP PT-BR", "DUAL JAP PT-BR" ("SUB PT-BR ENG" não entra) */
const AUDIO_TAG = /^(?:\s*(?:dual|[áa]udio|jap|jpn|jp|ja|pt-?br)\b[\s,/+&-]*)+$/i
const DUAL_TAG = /^\s*dual(?:[- ]?[áa]udio)?\s*$/i
/** uma língua sozinha num colchete ("ES-LA", "ENG"): quando vêm em fila, são as legendas */
const LANG_TAG = /^\s*(?:[a-z]{2}-[a-z]{2}|eng?|esp?|spa|fre?|ger|ita?|rus|ara)\s*$/i

/**
 * Os grupos brasileiros dizem o áudio e a legenda em colchetes separados: "[DUAL JAP PT-BR] [SUB PT-BR ENG]",
 * "[DUAL][PT-BR JAP]". Lendo o nome inteiro, o "SUB" faria o português parecer só da legenda.
 */
function taggedPtAudio(title: string): boolean {
  const tags = [...title.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1])
  if (BR_GROUP.test(title) && tags.some((t) => /^\s*dual\b/i.test(t))) return true
  const ptAudio = (t: string | undefined) => !!t && AUDIO_TAG.test(t) && /pt-?br/i.test(t)
  return tags.some(
    (t, i) =>
      (ptAudio(t) && /\bdual\b/i.test(t)) ||
      (DUAL_TAG.test(t) && ptAudio(tags[i + 1]) && !LANG_TAG.test(tags[i + 2] ?? '')),
  )
}

/**
 * Os grupos de fora listam as dublagens em inglês: "(English, Spanish, Portuguese Dubs)", "(… Portuguese Audios)".
 * Só vale quando o próprio parêntese fala de áudio: "(Portuguese Subs, English Dubs)" é legenda.
 */
function listedPtDub(title: string): boolean {
  return [...title.matchAll(/[([]([^()[\]]*)[)\]]/g)].some(([, inside]) => {
    const langs = /^(.*?)\b(?:dub(?:s|bed)?|audios?)\b(?:\s*\+\s*subs?)?\s*$/i.exec(inside)?.[1]
    return !!langs && /\bportuguese\b/i.test(langs) && !/\bsubs?\b/i.test(langs)
  })
}

/** sites brasileiros de torrent, na engrenagem do Torrentio ou no nome do arquivo ("Comando" sozinho é filme) */
const BR_SITE = /⚙️\s*(?:bludv|comando)\b|\bbludv\.|\bcomando(?:torrents|4kfilmes)?\.(?:com|to|la)\b/i

/** Nesses sites "DUAL" é português e o original, e o nome não diz a língua. (No começo do título, "Dual" é o filme.) */
const brSiteDual = (title: string, text: string): boolean => BR_SITE.test(text) && /\bdual\b/i.test(text.slice(title.search(/\s|$/)))

const LANG = '(?:pt-?br|pt|por|jap|jpn?|ja|eng?|esp?(?:-(?:ltn|la|es))?|spa|fre?|ger|de|ita?|rus?|ara?|telugu|hindi|tamil)'
/** "Audio: EN-ES-FR-PT", "audio JAP PT-BR ENG": as línguas coladas na palavra, até algo que não seja língua */
const AUDIO_LIST = new RegExp(`\\b[áa]udios?[\\s:-]+(${LANG}(?:[\\s,/+&-]+${LANG})*)(?![\\w-]|\\s*subs?\\b)`, 'gi')
/** "[Multi Audio][JPN][ENG][PT-BR][Multi Subs]": uma língua por colchete, com o japonês, entre o áudio e as legendas */
const AUDIO_TAGS = new RegExp(`audio\\]((?:\\s*\\[${LANG}\\])+)\\s*\\[[^\\]]*\\bsubs?\\b`, 'i')

function audioListPt(title: string): boolean {
  const lists = [...title.matchAll(AUDIO_LIST)].map((m) => m[1])
  const tags = AUDIO_TAGS.exec(title)?.[1]
  if (tags && /\[(?:jap|jpn?|ja)\]/i.test(tags)) lists.push(tags)
  // "pt"/"por" sozinhos podem ser outra coisa ("Audio por Fulano"): só junto de outra língua
  return lists.some((l) => /\bpt-?br\b/i.test(l) || (/\b(?:pt|por)\b/i.test(l) && /\w\W+\w/.test(l)))
}

/** Grupos de fora que juntam todas as dublagens do streaming e escrevem só "MULTi" ("Multi-Subs" sozinho é legenda) */
const MULTI_GROUP = /\bvaryg\b|\btoonshub\b/i
const MULTI_AUDIO = /\bmulti\b(?![- ]?subs?)/i

/** O que a TV Samsung não toca: aí a versão vai para o fim da fila (o nome pode estar errado, então ela não some). */
function tvBlock(v: Version, t: Traits): string | null {
  const text = [v.title, ...v.details].join(' ')
  const sound = text.match(/\b(dts|true-?hd|flac)(?=\b|-|x\b|hd\b)/i)
  if (sound) return `som em ${sound[1].toUpperCase().replace('TRUE-HD', 'TRUEHD')}, que a TV não toca`
  if (/\bhi10p?\b/i.test(text) || (t.codec === 'avc' && /\b10[- ]?bits?\b/i.test(text))) return 'H.264 de 10 bits, que a TV não toca'
  if (/\b(xvid|divx)\b/i.test(text)) return 'vídeo em DivX, que a TV não toca'
  return null
}
/** maior que qualquer soma das outras notas */
const TV_BLOCK = 500

/** A qualidade que um texto diz ("1080p", "4K"). */
export function resolutionIn(text: string): number | null {
  if (/\b(2160p|4k|uhd)\b/i.test(text)) return 2160
  const m = text.match(/\b1080p\b/i) ?? text.match(/\b720p\b/i) ?? text.match(/\b480p\b/i) ?? text.match(/\b360p\b/i)
  return m ? parseInt(m[0], 10) : null
}

export function analyze(v: Version): Traits {
  const text = [v.title, ...v.details].join(' ')
  const low = text.toLowerCase()
  const resolution = resolutionIn(low) ?? v.resolution ?? null

  let codec: Traits['codec'] = null
  if (/\bav1\b/.test(low)) codec = 'av1'
  else if (/\b(x265|hevc|h\.?265)\b/.test(low)) codec = 'hevc'
  else if (/\b(x264|avc|h\.?264)\b/.test(low)) codec = 'avc'

  const ptDub =
    /\bdublado\b|\bnacional\b/i.test(text) ||
    taggedPtAudio(v.title) ||
    listedPtDub(v.title) ||
    brSiteDual(v.title, text) ||
    audioListPt(v.title.replace(/_/g, ' ')) ||
    (DUBBISH.test(text) && PT_MARK.test(text) && !SUBS_TALK.test(text))
  return {
    resolution,
    codec,
    ptbr: /\b(pt-?br|por-?br|ptbr|pob)\b|portugu[eê]s|brazil|legendado|🇧🇷|🇵🇹/i.test(text),
    ptDub,
    maybePtDub: !ptDub && MULTI_GROUP.test(v.title) && MULTI_AUDIO.test(v.title),
    subs: /legend|\bsub(s|bed|title|titles)?\b|softsub|multi-?sub/i.test(text),
    multiSubs: /multi[- ]?subs?|multisub|multiple[- ]subtitle/i.test(text),
    dualAudio: /dual[- ]?audio|multi[- ]?audio/i.test(text),
    pack: /\bbatch\b|\bcomplete\b|\b\d{1,3}\s*~\s*\d{1,3}\b|\b\d{2,3}-\d{2,3}\b|\bseason \d+\b(?![^\n]*\be\d)|\bs\d{2}\b(?!e)/i.test(
      v.title,
    ),
    remux: /\bremux\b/i.test(low),
  }
}

export function scoreVersion(v: Version, ctx: RankContext): Ranked {
  const t = analyze(v)
  const reasons: string[] = v.doubt ? [v.doubt] : []
  let score = 0

  // vídeo direto (debrid): começa na hora, sem depender de seeds
  if (v.url) {
    score += 90
    reasons.push('vídeo direto')
  } else if (v.seeders === undefined) {
    score += 8
  } else if (v.seeders === 0) {
    score -= 40
    reasons.push('sem seeds')
  } else {
    score += Math.min(45, Math.round(10 * Math.log2(1 + v.seeders)))
    reasons.push(`${v.seeders} seeds`)
  }

  if (t.ptDub) {
    score += 32 + (ctx.preferDub ? PREFER_DUB_BONUS : 0)
    reasons.push('dublado em português')
  } else if (t.maybePtDub) {
    score += 30 + (ctx.preferDub ? MAYBE_DUB_BONUS : 0)
    reasons.push('provavelmente dublado em português')
  } else if (t.ptbr) {
    score += 30
    // a bandeira do Torrentio não diz se é áudio ou legenda
    reasons.push(t.subs ? 'legenda em português' : 'em português')
  } else if (t.multiSubs) {
    score += 15
    reasons.push('várias legendas')
  }

  if (t.resolution === 1080) score += 25
  else if (t.resolution === 720) score += 15
  else if (t.resolution === 2160) score += ctx.desktop && !ctx.tv ? 5 : -10
  else if (t.resolution === null) score += 8
  if (t.resolution) reasons.push(t.resolution === 2160 ? '4K' : `${t.resolution}p`)

  if (v.size !== undefined && !v.url) {
    // filmes em 4K/remux passam fácil de 15 GB: demoram demais para começar
    if (v.size > 15 * GB) {
      score -= 35
      reasons.push(`arquivo enorme (${formatBytes(v.size)})`)
    } else if (v.size > 4 * GB) {
      score -= 15
      reasons.push(`arquivo grande (${formatBytes(v.size)})`)
    } else if (v.size > 2.5 * GB) {
      score -= 5
    }
  }
  if (t.remux) score -= 5

  if (ctx.desktop) {
    // só as TVs de 2020 em diante tocam AV1
    if (t.codec === 'av1') score -= ctx.tv ? 25 : 3
    const block = ctx.tv ? tvBlock(v, t) : null
    if (block) {
      score -= TV_BLOCK
      reasons.push(block)
    }
  } else if (t.codec === 'hevc' || t.codec === 'av1') {
    score -= 30
    reasons.push(`${t.codec.toUpperCase()} (o navegador pode não tocar)`)
  } else if (t.codec === 'avc') {
    score += 10
  }

  if (t.pack) score -= 3
  if (t.dualAudio) reasons.push('áudio duplo')

  return { version: v, score, reasons }
}

/** Da melhor para a pior, com as suspeitas no fim. Empate fica na ordem em que veio. */
export function rankVersions(list: Version[], ctx: RankContext): Ranked[] {
  return list
    .map((v, i) => ({ r: scoreVersion(v, ctx), i }))
    .sort((a, b) => Number(!!a.r.version.doubt) - Number(!!b.r.version.doubt) || b.r.score - a.r.score || a.i - b.i)
    .map(({ r }) => r)
}

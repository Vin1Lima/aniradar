package com.vin1lima.vistream.player

import java.text.Normalizer
import kotlin.math.abs
import kotlin.math.min

/** Trechos que dá para pular. As regras e os números são os de src/lib/skip.ts. */
enum class SkipKind(val label: String, val undo: String) {
    INTRO("Pular abertura", "Ver a abertura"),
    RECAP("Pular recapitulação", "Ver a recapitulação"),
    CREDITS("Pular créditos", "Ver os créditos"),
}

data class SkipPart(
    val kind: SkipKind,
    /** segundos */
    val start: Double,
    /** null: vai até o fim do vídeo */
    val end: Double?,
    /** duração do vídeo em que o trecho foi medido */
    val length: Double? = null,
    /** pode ter história no trecho: nunca pula sozinho */
    val scene: Boolean = false,
)

/** Trecho conferido com o vídeo aberto; [exact]: pode pular sozinho. */
data class FittedPart(val kind: SkipKind, val start: Double, val end: Double, val exact: Boolean) {
    fun reachesEnd(duration: Double) = duration - end <= END_SECS
}

/** O que a página achou para o vídeo com este título. */
data class SkipData(val title: String, val parts: List<SkipPart>, val auto: Boolean)

/** Um capítulo do arquivo: nome e onde começa, em segundos. */
data class ChapterMark(val title: String?, val time: Double)

private const val EXACT_SECS = 5.0
private const val NEAR_SECS = 60.0
private const val MIN_SECS = 5.0
private const val MAX_SECS = 300.0
private const val TAIL_SECS = 2.0
private const val END_SECS = 15.0
/** o aviso do próximo episódio aparece quando falta isto */
const val UP_NEXT_SECS = 40.0
private const val OVER_FRACTION = 0.9
private const val DAY_SECS = 86_400.0

private val CHAPTER_KIND = listOf(
    SkipKind.INTRO to Regex("((op|opening|abertura)( (theme|song|credits))?|theme song)( ?\\d+)?"),
    SkipKind.CREDITS to Regex("(ed|ending|encerramento|credits|creditos|outro)( ?\\d+)?"),
    SkipKind.RECAP to Regex("recap|resumo|previously"),
)
private val OPENING_LIKE = Regex("\\b(op|opening|abertura|theme)( ?\\d+)?\\b")
private val OTHERS = Regex("[^a-z0-9]+")
private val ACCENTS = Regex("[\\u0300-\\u036f]")

/** Um trecho mandado pela página; null se algo nele não serve (os tempos vêm de bases de fora do app). */
fun skipPart(kind: String?, start: Double?, end: Double?, length: Double?, scene: Boolean): SkipPart? {
    val k = when (kind) {
        "intro" -> SkipKind.INTRO
        "recap" -> SkipKind.RECAP
        "credits" -> SkipKind.CREDITS
        else -> return null
    }
    if (start == null || start !in 0.0..DAY_SECS || (end != null && end !in 0.0..DAY_SECS)) return null
    return SkipPart(k, start, end, length?.takeIf { it in 0.0..DAY_SECS }, scene)
}

/** Os capítulos do arquivo que são abertura, recapitulação ou créditos, pelo nome. */
fun chapterParts(chapters: List<ChapterMark>, duration: Double?): List<SkipPart> {
    val names = chapters.map { Normalizer.normalize(it.title.orEmpty(), Normalizer.Form.NFD).replace(ACCENTS, "").lowercase().replace(OTHERS, " ").trim() }
    val kinds = names.map { name -> CHAPTER_KIND.firstOrNull { it.second.matches(name) }?.first }
    val hasOpening = names.any { OPENING_LIKE.containsMatchIn(it) }
    return chapters.indices.mapNotNull { i ->
        val start = chapters[i].time
        val end = chapters.getOrNull(i + 1)?.time ?: duration
        val kind = kinds[i]
        when {
            kind != null -> SkipPart(kind, start, end)
            // "Intro" costuma ser a cena antes da abertura: só vale sozinha e com tamanho de abertura, e é palpite
            names[i] == "intro" && !hasOpening && end != null && end - start in 20.0..180.0 -> SkipPart(SkipKind.INTRO, start, end, scene = true)
            else -> null
        }
    }
}

/** Confere os trechos com a duração do vídeo aberto. O capítulo do arquivo vence a internet, menos se é palpite. */
fun fitParts(chapters: List<SkipPart>, online: List<SkipPart>, duration: Double?): List<FittedPart> {
    if (duration == null || duration <= 0) return emptyList()
    fun fit(p: SkipPart, exact: Boolean): FittedPart? {
        val end = min(p.end ?: duration, duration)
        val secs = end - p.start
        if (p.start < 0 || secs < MIN_SECS || (p.kind != SkipKind.CREDITS && secs > MAX_SECS)) return null
        return FittedPart(p.kind, p.start, end, exact)
    }
    fun gap(p: SkipPart) = p.length?.let { abs(it - duration) } ?: NEAR_SECS
    return SkipKind.entries.flatMap { kind ->
        val own = chapters.filter { it.kind == kind }.mapNotNull { fit(it, !it.scene) }
        if (own.any { it.exact }) own else {
            val found = online.filter { it.kind == kind && gap(it) <= NEAR_SECS }
            val best = found.minOfOrNull { gap(it) }
            found.filter { gap(it) == best }.mapNotNull { fit(it, gap(it) <= EXACT_SECS && !it.scene) }.ifEmpty { own }
        }
    }.sortedBy { it.start }
}

/** Já dá para contar como visto ao passar para o próximo: nos créditos, ou quase no fim. */
fun nearlyOver(parts: List<FittedPart>, time: Double, duration: Double): Boolean =
    time >= duration * OVER_FRACTION || duration - time <= UP_NEXT_SECS ||
        parts.any { it.kind == SkipKind.CREDITS && it.start > duration / 2 && time >= it.start }

/** O trecho que está tocando agora. */
fun partAt(parts: List<FittedPart>, time: Double): FittedPart? = parts.firstOrNull { time >= it.start && time < it.end - TAIL_SECS }

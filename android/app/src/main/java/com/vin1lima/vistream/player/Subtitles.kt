package com.vin1lima.vistream.player

import java.util.Locale

/** Como o player mostra uma legenda: formato, idioma e o nome no menu de legendas. */
data class SubtitleInfo(val mimeType: String, val language: String?, val label: String)

private val LANGUAGE = Regex("^[a-z]{2,3}(-[A-Za-z]{2})?$")
private val PT_BR: Locale = Locale.forLanguageTag("pt-BR")

/** "Sintel.pt.srt" → SRT, "pt", "Português"; sem idioma no nome, o nome do arquivo vira o rótulo. */
fun subtitleInfo(fileName: String): SubtitleInfo {
    val ext = fileName.substringAfterLast('.', "").lowercase()
    val mime = when (ext) {
        "vtt" -> "text/vtt"
        "ass", "ssa" -> "text/x-ssa"
        else -> "application/x-subrip"
    }
    val base = fileName.substringBeforeLast('.')
    val code = base.substringAfterLast('.', "").takeIf { base.contains('.') && LANGUAGE.matches(it) }
    if (code != null) {
        val name = Locale.forLanguageTag(code).getDisplayName(PT_BR)
        if (name.isNotEmpty() && !name.equals(code, ignoreCase = true)) {
            return SubtitleInfo(mime, code, name.replaceFirstChar { it.titlecase(PT_BR) })
        }
    }
    return SubtitleInfo(mime, null, base)
}

private val HELPER_STREAM = Regex("^http://127\\.0\\.0\\.1:\\d+(?:/[0-9a-f]+)?/stream/([0-9a-f]{40})/(\\d+)$")

/** Endereço que o player pode abrir: só http e https (os add-ons são de terceiros; nada de arquivos do celular). */
fun isWebUrl(url: String): Boolean = Regex("^https?://.+", RegexOption.IGNORE_CASE).matches(url)

/** Arquivo do torrent por trás de um endereço do ajudante do celular (hash e índice), ou null. */
fun helperFile(url: String): Pair<String, Int>? =
    HELPER_STREAM.matchEntire(url)?.let { it.groupValues[1] to it.groupValues[2].toInt() }

package com.vin1lima.vistream.player

import java.util.Locale

/** Uma faixa de áudio ou legenda do vídeo, já tirada do Media3 (para montar o painel sem o player). */
data class TrackOption(
    val group: Int,
    val track: Int,
    val language: String?,
    val label: String?,
    val channels: Int,
    val forced: Boolean,
    val supported: Boolean,
    val selected: Boolean,
)

/** Uma linha do painel "Áudio e legenda". [key]: "a:g:t", "t:g:t" ou "t:off" ("Desligada", grupo -1). */
data class TrackRow(
    val key: String,
    val text: String,
    val enabled: Boolean,
    val selected: Boolean,
    val group: Int,
    val track: Int,
)

val SPEEDS = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f)

private val PT_BR: Locale = Locale.forLanguageTag("pt-BR")

/** "jpn" → "ja", "eng" → "en": nomes de idioma saem melhores do código de 2 letras */
private val TWO_LETTER: Map<String, String> by lazy {
    Locale.getISOLanguages().mapNotNull { two ->
        runCatching { Locale.forLanguageTag(two).isO3Language }.getOrNull()?.let { it to two }
    }.toMap() + mapOf("fre" to "fr", "ger" to "de", "chi" to "zh", "dut" to "nl", "gre" to "el", "per" to "fa", "cze" to "cs", "rum" to "ro", "slo" to "sk")
}

private fun displayLocale(code: String): Locale {
    val base = code.lowercase().split('-', '_').first()
    return Locale.forLanguageTag(TWO_LETTER[base] ?: base)
}

/** "1", "1,25", "0,5": velocidade como o painel mostra. */
fun speedText(s: Float): String {
    val text = if (s == s.toInt().toFloat()) s.toInt().toString() else s.toString().trimEnd('0')
    return text.replace('.', ',')
}

/** O idioma em português, com maiúscula ("Japonês"); português de qualquer tipo é "Português"; sem idioma, null. */
fun languageName(code: String?): String? {
    val c = code?.trim()?.takeIf { it.isNotEmpty() && !it.equals("und", ignoreCase = true) } ?: return null
    if (isPortuguese(c)) return "Português"
    val name = displayLocale(c).getDisplayLanguage(PT_BR)
    if (name.isBlank() || name.equals(c, ignoreCase = true)) return null
    return name.replaceFirstChar { it.titlecase(PT_BR) }
}

fun audioRows(options: List<TrackOption>): List<TrackRow> = rows("a", options, withChannels = true)

/** "Desligada" primeiro; ela fica marcada quando a legenda está desligada ou nenhuma está ligada. */
fun textRows(options: List<TrackOption>, textOff: Boolean): List<TrackRow> {
    val tracks = rows("t", options, withChannels = false).map { if (textOff) it.copy(selected = false) else it }
    val off = textOff || tracks.none { it.selected }
    return listOf(TrackRow("t:off", "Desligada", enabled = true, selected = off, group = -1, track = -1)) + tracks
}

private fun rows(prefix: String, options: List<TrackOption>, withChannels: Boolean): List<TrackRow> {
    val names = options.mapIndexed { i, o -> languageName(o.language) ?: "Faixa ${i + 1}" }
    val labels = options.map { meaningfulLabel(it) }
    fun tail(i: Int): String {
        val o = options[i]
        var t = labels[i]?.let { " · $it" }.orEmpty()
        if (o.forced) t += " (forçada)"
        if (withChannels) channelText(o.channels)?.let { t += " ($it)" }
        return t
    }
    // nomes iguais (mesmo idioma, sem rótulo e mesmos canais) ganham número: "Japonês 1", "Japonês 2"
    val plain = options.indices.map { names[it] + tail(it) }
    val numbered = options.indices.map { i ->
        val twins = plain.indices.filter { plain[it] == plain[i] }
        if (twins.size > 1 && languageName(options[i].language) != null) "${names[i]} ${twins.indexOf(i) + 1}${tail(i)}" else plain[i]
    }
    return options.mapIndexed { i, o ->
        val text = if (o.supported) numbered[i] else "${numbered[i]} — não toca neste celular"
        TrackRow("$prefix:${o.group}:${o.track}", text, enabled = o.supported, selected = o.selected, group = o.group, track = o.track)
    }
}

private fun channelText(channels: Int): String? = when (channels) {
    2 -> "estéreo"
    6 -> "5.1"
    8 -> "7.1"
    else -> null
}

/** O rótulo do arquivo, se diz algo além do idioma ("Japanese" num áudio japonês não diz). */
private fun meaningfulLabel(o: TrackOption): String? {
    val label = o.label?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val code = o.language?.trim().orEmpty()
    val same = buildSet {
        if (code.isNotEmpty()) {
            add(code.lowercase())
            add(displayLocale(code).getDisplayLanguage(PT_BR).lowercase())
            add(displayLocale(code).getDisplayLanguage(Locale.ENGLISH).lowercase())
            languageName(code)?.let { add(it.lowercase()) }
        }
    }
    return label.takeIf { it.lowercase() !in same }
}

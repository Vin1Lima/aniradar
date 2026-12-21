package com.vin1lima.vistream.player

/** "pt", "pt-BR", "por", "pob"…: a faixa está em português? */
fun isPortuguese(lang: String?): Boolean {
    val code = lang?.trim()?.lowercase()?.split('-', '_')?.firstOrNull() ?: return false
    return code == "pt" || code == "por" || code == "pob"
}

/**
 * Com "Preferir dublado", áudio em português dispensa a legenda em português (como o mpv com
 * --subs-with-matching-audio=no). A pessoa ainda liga a legenda pela engrenagem.
 */
fun wantSubtitles(dub: Boolean, audioLanguages: List<String?>): Boolean =
    !dub || audioLanguages.none(::isPortuguese)

package com.vin1lima.vistream.player

/** "pt", "pt-BR", "por", "pob"…: a faixa está em português? */
fun isPortuguese(lang: String?): Boolean {
    val code = lang?.trim()?.lowercase()?.split('-', '_')?.firstOrNull() ?: return false
    return code == "pt" || code == "por" || code == "pob"
}

/**
 * Com "Preferir dublado", o áudio em português tocando dispensa a legenda em português. Vale o
 * áudio que está tocando, não os que o arquivo tem: o português pode não ter decodificador neste
 * celular. A pessoa ainda liga a legenda pela engrenagem.
 */
fun wantSubtitles(dub: Boolean, playingAudio: String?): Boolean = !dub || !isPortuguese(playingAudio)

package com.vin1lima.vistream.player

import androidx.media3.common.C

/** Uma faixa do vídeo e se este celular consegue tocá-la. */
data class TrackSupport(val type: Int, val supported: Boolean)

/**
 * O Media3 descarta em silêncio a faixa que o celular não decodifica (ex.: HEVC 10 bits num
 * aparelho simples, som DTS): o vídeo ficaria preto ou mudo, sem aviso. Diz o que falta, ou null.
 */
fun unplayable(tracks: List<TrackSupport>): String? {
    fun missing(type: Int) = tracks.any { it.type == type } && tracks.none { it.type == type && it.supported }
    return when {
        missing(C.TRACK_TYPE_VIDEO) -> "Este celular não consegue tocar o formato deste vídeo. Escolha outra versão."
        missing(C.TRACK_TYPE_AUDIO) -> "Este celular não consegue tocar o som deste vídeo. Escolha outra versão."
        else -> null
    }
}

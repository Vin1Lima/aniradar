package com.vin1lima.vistream.player

import androidx.media3.common.Player
import java.util.Locale

/** depois disto sem ninguém compartilhando, o cartão de carregamento sugere outra versão */
private const val NOBODY_AFTER_MS = 30_000L
/** um engasgo mais curto que isto (ou pular para outro ponto) não merece aviso */
private const val STALL_AFTER_MS = 5_000L
private val PT_BR: Locale = Locale.forLanguageTag("pt-BR")

/**
 * A segunda linha do cartão "Carregando o vídeo…" para vídeo de torrent: procurando, pessoas e
 * velocidade, ou o aviso de que ninguém compartilha o arquivo.
 */
fun loadingLine(ready: Boolean, peers: Int, bytesPerSecond: Long, elapsedMs: Long): String {
    if (peers <= 0 && elapsedMs >= NOBODY_AFTER_MS) return "Ninguém compartilhando este arquivo agora. Tente outra versão."
    if (!ready) return "Procurando pessoas que compartilham…"
    val people = if (peers == 1) "1 pessoa conectada" else "$peers pessoas conectadas"
    return "$people · ${speedText(bytesPerSecond)}"
}

/**
 * Torrent que para de chegar com o vídeo já tocando (as pessoas saíram): sem isto a tela ficava só com
 * o círculo girando, por até 10 min. Vale enquanto o player espera para continuar; pausado, não.
 */
fun stalled(torrent: Boolean, started: Boolean, playWhenReady: Boolean, state: Int, bufferingMs: Long): Boolean =
    torrent && started && playWhenReady && state == Player.STATE_BUFFERING && bufferingMs >= STALL_AFTER_MS

/** O aviso do vídeo travado no meio: a mesma linha do carregamento e o que dá para fazer. */
fun stallText(ready: Boolean, peers: Int, bytesPerSecond: Long, bufferingMs: Long): String {
    val line = loadingLine(ready, peers, bytesPerSecond, bufferingMs)
    // sem ninguém compartilhando, a linha já manda tentar outra versão
    if (peers <= 0 && bufferingMs >= NOBODY_AFTER_MS) return line
    return "Download lento · $line\nSe demorar, volte e escolha outra versão."
}

/**
 * Só consulta o torrent com o cartão de carregamento na tela (ou com o aviso do vídeo travado): a
 * consulta espera a rede do torrent e gasta bateria à toa, e com o vídeo tocando ninguém a vê.
 */
inline fun <T> whileLoading(visible: Boolean, query: () -> T?): T? = if (visible) query() else null

/** A tela fica acesa carregando, tocando ou contando para o próximo episódio. */
fun keepScreenOn(loading: Boolean, playWhenReady: Boolean, state: Int, counting: Boolean): Boolean =
    loading || counting || (playWhenReady && (state == Player.STATE_BUFFERING || state == Player.STATE_READY))

private fun speedText(bytesPerSecond: Long): String {
    val mb = bytesPerSecond / (1024.0 * 1024.0)
    if (mb >= 1) return String.format(PT_BR, "%.1f MB/s", mb)
    return "${bytesPerSecond / 1024} KB/s"
}

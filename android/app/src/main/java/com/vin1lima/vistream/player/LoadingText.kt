package com.vin1lima.vistream.player

import androidx.media3.common.Player
import java.util.Locale

/** depois disto sem ninguém compartilhando, o cartão de carregamento sugere outra versão */
private const val NOBODY_AFTER_MS = 30_000L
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
 * Só consulta o torrent com o cartão de carregamento na tela: a consulta espera a rede do torrent e
 * gasta bateria à toa, e durante o vídeo ninguém a vê.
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

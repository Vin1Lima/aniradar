package com.vin1lima.vistream.helper

import java.net.URLDecoder
import java.net.URLEncoder
import kotlin.math.ceil

/**
 * Regras do torrent para assistir enquanto baixa: configuração da libtorrent, servidores públicos
 * em todo link e quantas peças pedir na frente. Funções puras, para testar sem a parte nativa.
 */
object StreamTuning {
    /** nomes de `settings_pack.int_types` */
    val INT_SETTINGS: List<Pair<String, Int>> = listOf(
        "connections_limit" to 200,
        "connection_speed" to 50,
        "torrent_connect_boost" to 30,
        "request_queue_time" to 2,
        "max_out_request_queue" to 1500,
        "whole_pieces_threshold" to 5,
        "piece_timeout" to 10,
        "request_timeout" to 10,
        "peer_timeout" to 60,
        "min_reconnect_time" to 1,
    )

    /** nomes de `settings_pack.bool_types` */
    val BOOL_SETTINGS: List<Pair<String, Boolean>> = listOf(
        "strict_end_game_mode" to false,
        "announce_to_all_trackers" to true,
        "announce_to_all_tiers" to true,
        "smooth_connects" to false,
    )

    /** servidores públicos conhecidos: ajudam quando o link (ex.: do RSS) não traz nenhum */
    val PUBLIC_TRACKERS: List<String> = listOf(
        "udp://tracker.opentrackr.org:1337/announce",
        "udp://open.stealth.si:80/announce",
        "udp://tracker.torrent.eu.org:451/announce",
        "udp://exodus.desync.com:6969/announce",
        "udp://open.demonii.com:1337/announce",
        "udp://explodie.org:6969/announce",
    )

    /** nós de partida da rede DHT */
    const val DHT_BOOTSTRAP =
        "router.bittorrent.com:6881,dht.transmissionbt.com:6881,router.utorrent.com:6881,dht.libtorrent.org:25401"

    private const val AHEAD_SECONDS = 30
    private const val AHEAD_MIN = 8
    private const val AHEAD_MAX = 64
    private const val START_BYTES = 8L * 1024 * 1024
    private const val END_PIECES = 2

    /** O magnet com os servidores públicos que ele ainda não tem. */
    fun withTrackers(magnet: String): String {
        val query = magnet.substringAfter('?', "")
        val have = query.split('&')
            .filter { it.startsWith("tr=", ignoreCase = true) }
            .map { runCatching { URLDecoder.decode(it.substring(3), "UTF-8") }.getOrDefault(it.substring(3)).trim() }
            .toSet()
        val extra = PUBLIC_TRACKERS.filter { it !in have }
        return magnet + extra.joinToString("") { "&tr=" + URLEncoder.encode(it, "UTF-8") }
    }

    /** Peças pedidas na frente: cerca de 30 s de vídeo pela velocidade atual, entre 8 e 64. */
    fun aheadPieces(pieceLength: Int, bytesPerSecond: Long): Int {
        if (pieceLength <= 0 || bytesPerSecond <= 0) return AHEAD_MIN
        val pieces = ceil(AHEAD_SECONDS.toDouble() * bytesPerSecond / pieceLength).toInt()
        return pieces.coerceIn(AHEAD_MIN, AHEAD_MAX)
    }

    /**
     * Peças que o player pede antes de tocar: o começo do arquivo (até 8 MB, ao menos uma peça) e as
     * 2 últimas (onde .mkv e .mp4 costumam guardar o índice). Em ordem, sem repetir.
     */
    fun edgePieces(firstPiece: Int, lastPiece: Int, pieceLength: Int): List<Int> {
        if (lastPiece < firstPiece) return emptyList()
        val startCount = if (pieceLength <= 0) 1 else maxOf(1L, START_BYTES / pieceLength).toInt()
        val start = firstPiece..minOf(lastPiece, firstPiece + startCount - 1)
        val end = maxOf(firstPiece, lastPiece - END_PIECES + 1)..lastPiece
        return (start + end).distinct().sorted()
    }
}

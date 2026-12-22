package com.vin1lima.vistream.helper

import java.net.URLDecoder
import java.net.URLEncoder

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

    /**
     * Peças pedidas com prazo à frente do ponto que o player lê. Medido no aparelho (Sintel, A/B):
     * pedir mais de uma vez (até 64 pela velocidade, ou 8 MB do começo) dividia a internet entre
     * muitas peças urgentes e a primeira imagem demorava mais.
     */
    const val AHEAD_PIECES = 8
    private const val END_BYTES = 1L * 1024 * 1024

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

    /**
     * Peças pedidas logo que o arquivo abre, antes de o player chegar nelas: a primeira e 1 MB do fim
     * (o índice do .mp4 e do .mkv costuma ficar lá, e o player o busca logo depois do começo; sem
     * isso, ele só começa a ser baixado depois que o começo chega). Sem repetir.
     */
    fun edgePieces(firstPiece: Int, lastPiece: Int, pieceLength: Int): List<Int> {
        if (lastPiece < firstPiece) return emptyList()
        val endCount = if (pieceLength <= 0) 1 else maxOf(1L, (END_BYTES + pieceLength - 1) / pieceLength).toInt()
        val end = maxOf(firstPiece, lastPiece - endCount + 1)..lastPiece
        return (listOf(firstPiece) + end).distinct()
    }
}

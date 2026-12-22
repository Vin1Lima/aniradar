package com.vin1lima.vistream.helper

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URLEncoder

class StreamTuningTest {
    private val sintel = "magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10"

    private fun count(text: String, part: String) = text.windowed(part.length).count { it == part }

    @Test fun configuracaoDeStreaming() {
        assertEquals(
            mapOf(
                "connections_limit" to 200, "connection_speed" to 50, "torrent_connect_boost" to 30,
                "request_queue_time" to 2, "max_out_request_queue" to 1500, "whole_pieces_threshold" to 5,
                "piece_timeout" to 10, "request_timeout" to 10, "peer_timeout" to 60, "min_reconnect_time" to 1,
            ),
            StreamTuning.INT_SETTINGS.toMap(),
        )
        assertEquals(
            mapOf(
                "strict_end_game_mode" to false, "announce_to_all_trackers" to true,
                "announce_to_all_tiers" to true, "smooth_connects" to false,
            ),
            StreamTuning.BOOL_SETTINGS.toMap(),
        )
    }

    @Test fun colocaOsTrackersPublicos() {
        val out = StreamTuning.withTrackers(sintel)
        assertEquals(6, StreamTuning.PUBLIC_TRACKERS.size)
        for (t in StreamTuning.PUBLIC_TRACKERS) assertTrue(t, out.contains("&tr=" + URLEncoder.encode(t, "UTF-8")))
        assertTrue(out.startsWith(sintel))
    }

    @Test fun naoRepeteTracker() {
        val encoded = "$sintel&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce"
        val out = StreamTuning.withTrackers(encoded)
        assertEquals(1, count(out, "tracker.opentrackr.org"))
        assertEquals(1, count(out, "open.stealth.si"))
        val plain = "$sintel&tr=udp://open.stealth.si:80/announce"
        val out2 = StreamTuning.withTrackers(plain)
        assertEquals(1, count(out2, "open.stealth.si"))
        for (host in listOf("tracker.opentrackr.org", "tracker.torrent.eu.org", "exodus.desync.com", "open.demonii.com", "explodie.org")) {
            assertEquals(host, 1, count(out2, host))
        }
    }

    /** medido no aparelho: mais peças urgentes de uma vez dividem a internet e atrasam a primeira imagem */
    @Test fun pecasNaFrenteFixas() {
        assertEquals(8, StreamTuning.AHEAD_PIECES)
    }

    @Test fun naoPassaDoFimDoArquivo() {
        assertEquals(listOf(10, 12), StreamTuning.edgePieces(10, 12, 16_777_216))
    }

    /** a primeira peça e 1 MB do fim (onde fica o índice do .mp4/.mkv), nada mais */
    @Test fun comecoEFim() {
        assertEquals(listOf(0, 999), StreamTuning.edgePieces(0, 999, 1_048_576))
    }

    @Test fun indiceDoSintelVemJuntoComOComeco() {
        assertEquals(listOf(0) + (979..986).toList(), StreamTuning.edgePieces(0, 986, 131_072))
    }

    @Test fun arquivoPequenoSemRepetir() {
        assertEquals(listOf(0), StreamTuning.edgePieces(0, 0, 1_048_576))
        assertEquals(listOf(0, 1), StreamTuning.edgePieces(0, 1, 1_048_576))
    }
}

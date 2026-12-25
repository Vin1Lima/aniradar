package com.vin1lima.vistream.player

import androidx.media3.common.Player
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LoadingTextTest {
    private val nobody = "Ninguém compartilhando este arquivo agora. Tente outra versão."

    @Test fun procurandoAntesDosMetadados() {
        assertEquals("Procurando pessoas que compartilham…", loadingLine(false, 0, 0, 5_000))
    }

    @Test fun pessoasEVelocidadeEmMB() {
        assertEquals("12 pessoas conectadas · 2,1 MB/s", loadingLine(true, 12, 2_202_009, 8_000))
    }

    @Test fun umaPessoaEmKB() {
        assertEquals("1 pessoa conectada · 500 KB/s", loadingLine(true, 1, 512_000, 8_000))
    }

    @Test fun ninguemDepoisDe30s() {
        assertEquals(nobody, loadingLine(true, 0, 0, 30_000))
        assertEquals(nobody, loadingLine(false, 0, 0, 31_000))
    }

    /** tocando, o cartão de carregamento está escondido: não pergunta nada ao torrent (o player não engasga) */
    @Test fun escondidoNaoPerguntaAoTorrent() {
        var asked = 0
        assertEquals(null, whileLoading(visible = false) { asked++; "info" })
        assertEquals(0, asked)
        assertEquals("info", whileLoading(visible = true) { asked++; "info" })
        assertEquals(1, asked)
    }

    // ---- torrent que para de chegar no meio do vídeo ----

    private fun stalledFor(ms: Long, torrent: Boolean = true, started: Boolean = true, playWhenReady: Boolean = true, state: Int = Player.STATE_BUFFERING) =
        stalled(torrent, started, playWhenReady, state, ms)

    @Test fun travadoHaMaisDe5sMostraOAviso() {
        assertTrue(stalledFor(5_000))
        assertTrue(stalledFor(60_000))
    }

    /** um engasgo curto, ou pular para outro ponto, não chama a atenção */
    @Test fun engasgoCurtoNaoMostraNada() {
        assertFalse(stalledFor(0))
        assertFalse(stalledFor(4_999))
    }

    @Test fun soParaTorrentQueJaTinhaComecadoEEstaEsperando() {
        assertFalse("vídeo direto", stalledFor(10_000, torrent = false))
        assertFalse("antes de começar vale o cartão de carregamento", stalledFor(10_000, started = false))
        assertFalse("pausado", stalledFor(10_000, playWhenReady = false))
        assertFalse("voltou a tocar", stalledFor(10_000, state = Player.STATE_READY))
        assertFalse("acabou", stalledFor(10_000, state = Player.STATE_ENDED))
        assertFalse("deu erro", stalledFor(10_000, state = Player.STATE_IDLE))
    }

    @Test fun avisoTrazPessoasVelocidadeEOQueFazer() {
        assertEquals(
            "Download lento · 3 pessoas conectadas · 85 KB/s\nSe demorar, volte e escolha outra versão.",
            stallText(true, 3, 87_040, 8_000),
        )
    }

    /** sem ninguém há 30 s, a linha do carregamento já diz o que fazer */
    @Test fun avisoSemNinguemCompartilhando() {
        assertEquals(nobody, stallText(true, 0, 0, 30_000))
    }
}

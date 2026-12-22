package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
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
}

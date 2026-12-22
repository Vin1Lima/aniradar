package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SubtitlesTest {
    @Test fun idiomaPeloNomeDoArquivo() {
        val s = subtitleInfo("Sintel.pt.srt")
        assertEquals("pt", s.language)
        assertEquals("Português", s.label)
        assertEquals("application/x-subrip", s.mimeType)
    }

    @Test fun idiomaComRegiao() = assertEquals("Português (Brasil)", subtitleInfo("Ep 01.pt-BR.ass").label)

    @Test fun assViraSsa() = assertEquals("text/x-ssa", subtitleInfo("Ep 01.pt-BR.ass").mimeType)

    @Test fun vtt() = assertEquals("text/vtt", subtitleInfo("legenda.vtt").mimeType)

    @Test fun semIdiomaUsaONome() {
        val s = subtitleInfo("[Erai-raws] Frieren - 01.srt")
        assertNull(s.language)
        assertEquals("[Erai-raws] Frieren - 01", s.label)
    }

    @Test fun enderecoDoAjudante() =
        assertEquals("0123456789abcdef0123456789abcdef01234567" to 8, helperFile("http://127.0.0.1:4100/stream/0123456789abcdef0123456789abcdef01234567/8"))

    @Test fun enderecoDoAjudanteComChave() =
        assertEquals("0123456789abcdef0123456789abcdef01234567" to 8, helperFile("http://127.0.0.1:4100/a1b2c3/stream/0123456789abcdef0123456789abcdef01234567/8"))

    @Test fun soTocaEnderecosDaWeb() {
        assertTrue(isWebUrl("https://exemplo.com/v.mkv"))
        assertTrue(isWebUrl("HTTP://127.0.0.1:4100/stream/a/0"))
        for (bad in listOf("file:///data/data/com.vin1lima.vistream/x", "content://sms/inbox", "/sdcard/v.mkv", "javascript:alert(1)", "")) {
            assertFalse(bad, isWebUrl(bad))
        }
    }

    @Test fun enderecoDeFora() = assertNull(helperFile("https://exemplo.com/legenda.srt"))
}

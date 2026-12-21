package com.vin1lima.vistream.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LanguagesTest {
    @Test
    fun reconhecePortugues() {
        listOf("pt", "pt-BR", "pt-br", "por", "pob", "PT", "pt_BR").forEach { assertTrue(it, isPortuguese(it)) }
        listOf(null, "", "ja", "en", "jpn", "spa").forEach { assertFalse(it.toString(), isPortuguese(it)) }
    }

    @Test
    fun legendaSaiSoQuandoOAudioTocandoEPortugues() {
        assertTrue(wantSubtitles(false, "pt"))
        assertFalse(wantSubtitles(true, "pt-BR"))
        assertFalse(wantSubtitles(true, "pob"))
        // há áudio em português no arquivo, mas toca o japonês (português sem decodificador, ou escolhido na engrenagem)
        assertTrue(wantSubtitles(true, "ja"))
        assertTrue(wantSubtitles(true, null))
    }
}

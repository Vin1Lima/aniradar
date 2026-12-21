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
    fun legendaSoQuandoNaoHaAudioEmPortuguesComAOpcao() {
        assertTrue(wantSubtitles(false, listOf("pt")))
        assertFalse(wantSubtitles(true, listOf("ja", "pt-BR")))
        assertTrue(wantSubtitles(true, listOf("ja", "en")))
        assertTrue(wantSubtitles(true, listOf(null)))
        assertTrue(wantSubtitles(true, emptyList()))
    }
}

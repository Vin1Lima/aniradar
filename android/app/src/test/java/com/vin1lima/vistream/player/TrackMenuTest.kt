package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrackMenuTest {
    private fun option(
        language: String?,
        track: Int = 0,
        group: Int = 0,
        label: String? = null,
        channels: Int = 2,
        forced: Boolean = false,
        supported: Boolean = true,
        selected: Boolean = false,
    ) = TrackOption(group, track, language, label, channels, forced, supported, selected)

    @Test fun nomesEmPortugues() {
        assertEquals("Japonês", languageName("jpn"))
        assertEquals("Inglês", languageName("en"))
        assertEquals("Português", languageName("pob"))
        assertEquals("Português", languageName("pt-BR"))
        assertEquals("Português", languageName("por"))
        assertNull(languageName("und"))
        assertNull(languageName(null))
    }

    @Test fun audioComCanais() {
        val rows = audioRows(listOf(option("pt", group = 0, channels = 6), option("ja", group = 1, channels = 2)))
        assertEquals(listOf("Português (5.1)", "Japonês (estéreo)"), rows.map { it.text })
        assertEquals("Japonês (7.1)", audioRows(listOf(option("ja", channels = 8))).single().text)
        assertEquals("Japonês", audioRows(listOf(option("ja", channels = 1))).single().text)
        assertEquals("Japonês", audioRows(listOf(option("ja", channels = 0))).single().text)
        assertEquals(listOf("a:0:0", "a:1:0"), rows.map { it.key })
    }

    @Test fun naoTocaFicaApagado() {
        val row = audioRows(listOf(option("pt", channels = 6, supported = false))).single()
        assertFalse(row.enabled)
        assertTrue(row.text, row.text.endsWith(" — não toca neste celular"))
    }

    @Test fun legendaComDesligada() {
        val options = listOf(
            option("pt", group = 0, selected = true),
            option("en", group = 1),
            option("pt", group = 2, forced = true),
        )
        val rows = textRows(options, textOff = false)
        assertEquals(listOf("Desligada", "Português", "Inglês", "Português (forçada)"), rows.map { it.text })
        assertEquals(listOf(false, true, false, false), rows.map { it.selected })
        assertEquals(listOf("t:off", "t:0:0", "t:1:0", "t:2:0"), rows.map { it.key })
        assertEquals(-1, rows.first().group)
        val off = textRows(options, textOff = true)
        assertEquals(listOf(true, false, false, false), off.map { it.selected })
    }

    @Test fun mesmoIdiomaGanhaRotuloOuNumero() {
        val labeled = audioRows(listOf(option("ja", group = 0, label = null), option("ja", group = 1, label = "Comentário")))
        assertEquals(listOf("Japonês (estéreo)", "Japonês · Comentário (estéreo)"), labeled.map { it.text })
        val unknown = audioRows(listOf(option(null, group = 0, channels = 0), option("und", group = 1, channels = 0)))
        assertEquals(listOf("Faixa 1", "Faixa 2"), unknown.map { it.text })
        val twins = audioRows(listOf(option("ja", group = 0, channels = 0), option("ja", group = 1, channels = 0)))
        assertEquals(listOf("Japonês 1", "Japonês 2"), twins.map { it.text })
    }

    @Test fun rotuloQueSoRepeteOIdiomaNaoAparece() {
        assertEquals("Japonês", audioRows(listOf(option("ja", label = "Japanese", channels = 0))).single().text)
        assertEquals("Japonês", audioRows(listOf(option("ja", label = "Japonês", channels = 0))).single().text)
    }

    @Test fun soUmAudioSemLegenda() {
        assertEquals(1, audioRows(listOf(option("ja"))).size)
        val text = textRows(emptyList(), textOff = true)
        assertEquals(listOf("Desligada"), text.map { it.text })
        assertTrue(text.single().selected)
    }

    @Test fun velocidades() {
        assertEquals(listOf("0,5", "0,75", "1", "1,25", "1,5", "2"), SPEEDS.map(::speedText))
    }
}

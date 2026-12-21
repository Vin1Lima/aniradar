package com.vin1lima.vistream.helper

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class TextEncodingTest {
    @Test fun utf8FicaComoEsta() {
        val bytes = "1\n00:00:01,000 --> 00:00:02,000\nVocê não\n".toByteArray(Charsets.UTF_8)
        assertArrayEquals(bytes, subtitleUtf8(bytes))
    }

    // legendas em português costumam vir no formato antigo do Windows (Latin-1/1252)
    @Test fun latin1ViraUtf8() =
        assertEquals("Você tem sorte, ação", String(subtitleUtf8("Você tem sorte, ação".toByteArray(charset("windows-1252"))), Charsets.UTF_8))

    @Test fun aspasDoWindowsViramUtf8() =
        assertEquals("“olá”", String(subtitleUtf8(byteArrayOf(0x93.toByte(), 'o'.code.toByte(), 'l'.code.toByte(), 0xE1.toByte(), 0x94.toByte())), Charsets.UTF_8))

    @Test fun utf16ComMarcaViraUtf8() {
        val bytes = byteArrayOf(0xFF.toByte(), 0xFE.toByte()) + "Você".toByteArray(Charsets.UTF_16LE)
        assertEquals("Você", String(subtitleUtf8(bytes), Charsets.UTF_8))
    }

    @Test fun ehLegenda() {
        assertEquals(true, isSubtitleFile("Sintel.pt.srt"))
        assertEquals(true, isSubtitleFile("Ep 01.ASS"))
        assertEquals(false, isSubtitleFile("Sintel.mkv"))
    }
}

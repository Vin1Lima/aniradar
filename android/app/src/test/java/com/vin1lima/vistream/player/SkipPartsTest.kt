package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** Os mesmos casos de src/lib/skip.test.ts. */
class SkipPartsTest {
    private fun c(title: String?, time: Double) = ChapterMark(title, time)
    private val intro = SkipPart(SkipKind.INTRO, 10.0, 100.0, 1400.0)

    @Test fun capitulosOpEEdViramTrechos() {
        val chapters = listOf(c("Resumo", 0.0), c("OP", 60.0), c("Parte A", 150.0), c("Créditos", 1300.0), c("Prévia", 1390.0))
        assertEquals(
            listOf(
                SkipPart(SkipKind.RECAP, 0.0, 60.0),
                SkipPart(SkipKind.INTRO, 60.0, 150.0),
                SkipPart(SkipKind.CREDITS, 1300.0, 1390.0),
            ),
            chapterParts(chapters, 1420.0),
        )
        assertEquals(listOf(SkipPart(SkipKind.CREDITS, 1300.0, 1420.0)), chapterParts(listOf(c("Ending 2", 1300.0)), 1420.0))
    }

    @Test fun introAntesDeOpNaoEAbertura() {
        val cold = listOf(c("Intro", 0.0), c("Opening", 90.0), c("A", 180.0))
        assertEquals(listOf(SkipPart(SkipKind.INTRO, 90.0, 180.0)), chapterParts(cold, 1400.0))
    }

    @Test fun aberturaComOutroNomeMostraQueIntroEACenaInicial() {
        for (title in listOf("Opening Theme", "Opening Credits", "OP - Song", "Theme Song", "OP1", "OP 2")) {
            val cold = listOf(c("Intro", 0.0), c(title, 100.0), c("A", 190.0))
            assertEquals(title, listOf(SkipPart(SkipKind.INTRO, 100.0, 190.0)), chapterParts(cold, 1400.0))
        }
        for (title in listOf("Opening Scene", "Main Theme")) {
            assertTrue(title, chapterParts(listOf(c("Intro", 0.0), c(title, 100.0), c("A", 190.0)), 1400.0).isEmpty())
        }
    }

    @Test fun introEPalpiteEAInternetVence() {
        val guess = listOf(SkipPart(SkipKind.INTRO, 0.0, 90.0, scene = true))
        assertEquals(listOf(FittedPart(SkipKind.INTRO, 0.0, 90.0, exact = false)), fitParts(guess, emptyList(), 1400.0))
        assertEquals(listOf(FittedPart(SkipKind.INTRO, 10.0, 100.0, exact = true)), fitParts(guess, listOf(intro), 1400.0))
    }

    @Test fun passarParaOProximoSoContaNoFim() {
        val credits = listOf(FittedPart(SkipKind.CREDITS, 1200.0, 1290.0, exact = true))
        assertFalse(nearlyOver(emptyList(), 120.0, 1440.0))
        assertFalse(nearlyOver(emptyList(), 1290.0, 1440.0))
        assertTrue(nearlyOver(emptyList(), 1296.0, 1440.0))
        assertFalse(nearlyOver(credits, 1199.0, 1440.0))
        assertTrue(nearlyOver(credits, 1201.0, 1440.0))
        assertTrue(nearlyOver(emptyList(), 200.0, 240.0))
        assertFalse(nearlyOver(listOf(FittedPart(SkipKind.CREDITS, 60.0, 90.0, exact = true)), 100.0, 1440.0))
    }

    @Test fun introSozinhaPrecisaDeTamanhoDeAbertura() {
        assertEquals(listOf(SkipPart(SkipKind.INTRO, 30.0, 120.0, scene = true)), chapterParts(listOf(c("Intro", 30.0), c("A", 120.0)), 1400.0))
        assertTrue(chapterParts(listOf(c("Intro", 0.0), c("A", 300.0)), 1400.0).isEmpty())
        assertTrue(chapterParts(listOf(c("Intro", 0.0), c("A", 10.0)), 1400.0).isEmpty())
    }

    @Test fun nomeQueSoContemAPalavraNaoConta() {
        assertTrue(chapterParts(listOf(c("Operação resgate", 0.0), c(null, 90.0), c("Editora", 200.0)), 1400.0).isEmpty())
    }

    @Test fun capituloDoArquivoVenceAInternet() {
        assertEquals(
            listOf(FittedPart(SkipKind.INTRO, 60.0, 150.0, exact = true)),
            fitParts(listOf(SkipPart(SkipKind.INTRO, 60.0, 150.0)), listOf(intro), 1400.0),
        )
    }

    @Test fun aDuracaoDizSeOsTemposServem() {
        assertEquals(listOf(FittedPart(SkipKind.INTRO, 10.0, 100.0, exact = true)), fitParts(emptyList(), listOf(intro), 1404.0))
        assertFalse(fitParts(emptyList(), listOf(intro), 1440.0).single().exact)
        assertFalse(fitParts(emptyList(), listOf(intro.copy(length = null)), 1400.0).single().exact)
        assertFalse(fitParts(emptyList(), listOf(intro.copy(scene = true)), 1400.0).single().exact)
        assertTrue(fitParts(emptyList(), listOf(intro), 1490.0).isEmpty())
        assertTrue(fitParts(emptyList(), listOf(intro), null).isEmpty())
    }

    @Test fun ficaAMedicaoDeDuracaoMaisProxima() {
        val parts = listOf(intro.copy(start = 1.0, end = 91.0, length = 1430.0), intro.copy(start = 20.0, end = 110.0, length = 1401.0))
        assertEquals(listOf(FittedPart(SkipKind.INTRO, 20.0, 110.0, exact = true)), fitParts(emptyList(), parts, 1400.0))
    }

    @Test fun semFimVaiAteOFimETrechoImpossivelSai() {
        assertEquals(
            listOf(FittedPart(SkipKind.CREDITS, 1300.0, 1400.0, exact = true)),
            fitParts(emptyList(), listOf(SkipPart(SkipKind.CREDITS, 1300.0, null, 1400.0)), 1400.0),
        )
        for ((start, end) in listOf(10.0 to 12.0, 10.0 to 500.0, 1500.0 to 1600.0)) {
            assertTrue(fitParts(emptyList(), listOf(intro.copy(start = start, end = end)), 1400.0).isEmpty())
        }
    }

    @Test fun trechoDeAgoraEFimDoVideo() {
        val p = FittedPart(SkipKind.INTRO, 10.0, 100.0, exact = true)
        assertNull(partAt(listOf(p), 9.9))
        assertSame(p, partAt(listOf(p), 10.0))
        assertNull(partAt(listOf(p), 98.0))
        assertTrue(FittedPart(SkipKind.CREDITS, 1300.0, 1390.0, true).reachesEnd(1400.0))
        assertFalse(FittedPart(SkipKind.CREDITS, 1300.0, 1370.0, true).reachesEnd(1400.0))
    }

    @Test fun trechoEstranhoVindoDaPaginaNaoEntra() {
        assertEquals(SkipPart(SkipKind.CREDITS, 5.0, null, 1400.0), skipPart("credits", 5.0, null, 1400.0, scene = false))
        assertNull(skipPart("outro", 5.0, 9.0, null, false))
        assertNull(skipPart("intro", -1.0, 9.0, null, false))
        assertNull(skipPart("intro", Double.NaN, 9.0, null, false))
        assertNull(skipPart("intro", 1.0, 90_000.0, null, false))
        assertNull(skipPart("intro", null, 9.0, null, false))
        assertEquals(SkipPart(SkipKind.INTRO, 1.0, 91.0, null, scene = true), skipPart("intro", 1.0, 91.0, Double.NaN, true))
    }
}

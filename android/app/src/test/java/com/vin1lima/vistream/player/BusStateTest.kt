package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class BusStateTest {
    private val ep1 = PlayerSession("Ep 1", next = "Ep 2")
    private val ep2 = PlayerSession("Ep 2")
    private val video1 = PlayOptions(url = "http://exemplo.com/1.mkv", title = "Ep 1")
    private val video2 = PlayOptions(url = "http://exemplo.com/2.mkv", title = "Ep 2")

    @Test fun semPararATelaLigaComOQueFoiPedido() {
        val bus = BusState()
        bus.prepare(ep1)
        bus.play(video1)
        assertTrue(bus.attach())
        assertEquals(ep1, bus.session)
        assertSame(video1, bus.pending)
    }

    /** ex.: o torrent falha na hora ("pouco espaço") e a página manda parar com a tela ainda abrindo */
    @Test fun pararAntesDeATelaLigarFechaAoLigar() {
        val bus = BusState()
        bus.prepare(ep1)
        bus.play(video1)
        bus.stopUnattached()
        assertNull(bus.session)
        assertNull(bus.pending)
        assertNull(bus.current)
        assertFalse("a tela ficou aberta em \"Carregando…\" com o vídeo já parado", bus.attach())
    }

    @Test fun pedidoParadoNaoTocaNaProximaTela() {
        val bus = BusState()
        bus.play(video1)
        bus.stopUnattached()
        assertFalse(bus.attach())
        bus.prepare(ep2)
        assertTrue("um pedido novo abre normalmente", bus.attach())
        assertEquals(ep2, bus.session)
        assertNull(bus.pending)
        assertNull(bus.current)
    }

    @Test fun tocarDepoisDeParadoAbreNormalmente() {
        val bus = BusState()
        bus.prepare(ep1)
        bus.stopUnattached()
        bus.play(video2)
        assertTrue(bus.attach())
        assertEquals("Ep 2", bus.session?.title)
        assertSame(video2, bus.pending)
    }

    /** troca de episódio com a tela ainda abrindo: parar e logo preparar o seguinte aproveita a mesma tela */
    @Test fun pararEPrepararOSeguinteAntesDeLigar() {
        val bus = BusState()
        bus.prepare(ep1)
        bus.stopUnattached()
        bus.prepare(ep2)
        assertTrue(bus.attach())
        assertEquals(ep2, bus.session)
    }

    @Test fun pararLevaOsTrechosDePularJunto() {
        val bus = BusState()
        bus.prepare(ep1)
        bus.skip = SkipData("Ep 1", emptyList(), auto = false)
        bus.stopUnattached()
        assertNull(bus.skip)
    }

    @Test fun oQueTocaViraOAtualEGuardaAPosicao() {
        val bus = BusState()
        bus.play(video1)
        bus.consumed(video1)
        assertNull(bus.pending)
        bus.savePosition(42.0)
        assertEquals(42.0, bus.current?.start)
        bus.clear()
        assertNull(bus.session)
        assertNull(bus.current)
    }
}

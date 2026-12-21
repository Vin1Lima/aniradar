package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class MobileDataGateTest {
    private var metered = true
    private var remembered = false
    private val asks = AtomicInteger()
    @Volatile private var clock = 1_000_000L
    private val gate = MobileDataGate(
        metered = { metered },
        remembered = { remembered },
        saveRemember = { remembered = true },
        onAsk = { asks.incrementAndGet() },
        now = { clock },
    )
    private val pool = Executors.newCachedThreadPool()

    private fun awaitLater(timeoutMs: Long = 5000) = pool.submit<Boolean> { gate.await(timeoutMs) }

    private fun waitForAsk(n: Int = 1) {
        val end = System.currentTimeMillis() + 2000
        while (asks.get() < n && System.currentTimeMillis() < end) Thread.sleep(5)
    }

    @Test fun noWiFiNaoPergunta() {
        metered = false
        assertTrue(gate.await(10))
        assertEquals(0, asks.get())
    }

    // [anti-objetivo] fora do Wi-Fi o download espera a resposta: nada baixa antes
    @Test fun dadosMoveisEsperaAResposta() {
        val r = awaitLater()
        waitForAsk()
        assertFalse(r.isDone)
        gate.answer(allow = true, remember = false)
        assertTrue(r.get(2, TimeUnit.SECONDS))
        assertEquals(1, asks.get())
    }

    @Test fun cancelarRecusa() {
        val r = awaitLater()
        waitForAsk()
        gate.answer(allow = false, remember = false)
        assertFalse(r.get(2, TimeUnit.SECONDS))
    }

    @Test fun doisPedidosUmaPergunta() {
        val a = awaitLater()
        waitForAsk()
        val b = awaitLater()
        Thread.sleep(50)
        gate.answer(allow = true, remember = false)
        assertTrue(a.get(2, TimeUnit.SECONDS))
        assertTrue(b.get(2, TimeUnit.SECONDS))
        assertEquals(1, asks.get())
    }

    @Test fun assistirValeParaORestoDaSessao() {
        val r = awaitLater()
        waitForAsk()
        gate.answer(allow = true, remember = false)
        r.get(2, TimeUnit.SECONDS)
        assertTrue(gate.await(10))
        assertTrue(gate.allowedNow())
        assertFalse(remembered)
    }

    @Test fun depoisDeCancelarPerguntaDeNovo() {
        val r = awaitLater()
        waitForAsk()
        gate.answer(allow = false, remember = false)
        r.get(2, TimeUnit.SECONDS)
        clock += 60_000 // outro vídeo, um minuto depois
        val r2 = awaitLater()
        waitForAsk(2)
        assertEquals(2, asks.get())
        gate.answer(allow = true, remember = false)
        assertTrue(r2.get(2, TimeUnit.SECONDS))
    }

    @Test fun lembrarGuardaAEscolha() {
        val r = awaitLater()
        waitForAsk()
        gate.answer(allow = true, remember = true)
        r.get(2, TimeUnit.SECONDS)
        assertTrue(remembered)
    }

    // a pergunta aparece quando o player abre, às vezes antes de o torrent chegar ao ajudante
    @Test fun cancelarAntesDoPedidoRecusaOPedidoQueChega() {
        gate.answer(allow = false, remember = false)
        assertFalse(gate.await(1000))
        assertEquals(0, asks.get())
    }

    @Test fun semRespostaDesiste() = assertFalse(gate.await(50))
}

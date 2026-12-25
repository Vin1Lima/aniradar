package com.vin1lima.vistream.ajudante

import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class PrazoTest {
    private val video = "Frieren - Episódio 1\nRápida · 720p"

    /** Como um pedido do OkHttp parado num site lento: cancelar a corrotina não o interrompe. */
    private fun presa(solta: CountDownLatch, ms: Long): suspend () -> List<String> = {
        solta.await(ms, TimeUnit.MILLISECONDS)
        listOf("tarde demais")
    }

    private fun <T> medir(faz: () -> T): Pair<T, Long> {
        val inicio = System.nanoTime()
        val valor = faz()
        return valor to (System.nanoTime() - inicio) / 1_000_000
    }

    @Test fun `fonte lenta nao segura os videos da rapida`() {
        val solta = CountDownLatch(1)
        try {
            val (achados, levou) = medir { Prazo(500).juntar(listOf(presa(solta, 4_000), { listOf(video) })) }
            assertEquals(listOf(video), achados)
            assertTrue("a resposta levou $levou ms, o prazo era 500", levou < 2_000)
        } finally {
            solta.countDown()
        }
    }

    @Test fun `com todas prontas a resposta e a de sempre, na ordem das fontes e sem esperar o prazo`() {
        val devagar: suspend () -> List<String> = { delay(150); listOf("a1", "a2") }
        val (achados, levou) = medir { Prazo(10_000).juntar(listOf(devagar, { listOf("b1") }, { emptyList() })) }
        assertEquals(listOf("a1", "a2", "b1"), achados)
        assertTrue("esperou o prazo inteiro: $levou ms", levou < 5_000)
    }

    /** a consulta do nome no Kitsu gasta do mesmo prazo: sobra menos para as fontes */
    @Test fun `o prazo conta desde que foi aberto`() {
        val solta = CountDownLatch(1)
        try {
            val prazo = Prazo(1_500)
            Thread.sleep(1_000)
            val (achados, levou) = medir { prazo.juntar(listOf(presa(solta, 4_000), { listOf(video) })) }
            assertEquals(listOf(video), achados)
            assertTrue("as fontes tiveram $levou ms, só sobravam 500", levou < 1_300)
        } finally {
            solta.countDown()
        }
    }

    @Test fun `fonte que quebra vira nada e nao derruba as outras`() {
        val quebrada: suspend () -> List<String> = { throw IllegalStateException("site fora do ar") }
        assertEquals(listOf(video), Prazo(5_000).juntar(listOf(quebrada, { listOf(video) })))
    }

    @Test fun `sem fontes nao ha o que esperar`() {
        assertEquals(emptyList<String>(), Prazo(5_000).juntar(emptyList<suspend () -> List<String>>()))
    }
}

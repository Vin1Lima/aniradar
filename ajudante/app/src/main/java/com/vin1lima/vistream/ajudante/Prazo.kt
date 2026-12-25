package com.vin1lima.vistream.ajudante

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Um prazo só para a resposta inteira, contado desde que foi aberto: o ViStream espera 15 s por ela, e
 * o que chega depois disso se perde junto com o que já estava pronto.
 */
internal class Prazo(ms: Long) {
    private val fim = System.nanoTime() + ms * 1_000_000

    /** quanto falta, em ms (zero depois de vencido) */
    fun resto(): Long = ((fim - System.nanoTime()) / 1_000_000).coerceAtLeast(0)

    /**
     * Pergunta a todas as fontes ao mesmo tempo e devolve, na ordem delas, o que ficou pronto até o
     * prazo. Cada uma roda solta, fora de quem espera: um pedido de rede parado num site lento não
     * atende ao cancelamento, e esperar por ele (como o awaitAll fazia) derrubava as outras fontes.
     * A que não terminou fica para trás, cancelada, e não entra na resposta; a que quebra vira nada.
     */
    fun <T> juntar(fontes: List<suspend () -> List<T>>): List<T> {
        val pedidos = fontes.map { f -> SOLTAS.async { f() } }
        return runBlocking {
            withTimeoutOrNull(resto()) { pedidos.joinAll() }
            // só as que terminaram bem: o await delas não espera nada
            val prontos = pedidos.filter { it.isCompleted && !it.isCancelled }.flatMap { it.await() }
            pedidos.forEach { it.cancel() }
            prontos
        }
    }

    private companion object {
        /** sem pai: quem pede não precisa esperar as que atrasam, e a falha de uma não cancela as outras */
        val SOLTAS = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}

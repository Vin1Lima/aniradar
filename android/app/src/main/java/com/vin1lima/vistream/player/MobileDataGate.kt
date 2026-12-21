package com.vin1lima.vistream.player

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * "Assistir pelos dados móveis?": fora do Wi-Fi, o download espera a resposta da pessoa antes de
 * começar. Vários pedidos ao mesmo tempo fazem uma pergunta só. "Assistir" vale até o app fechar
 * (ou para sempre, com "Lembrar a escolha"); "Cancelar" recusa os pedidos que estavam esperando.
 */
class MobileDataGate(
    private val metered: () -> Boolean,
    private val remembered: () -> Boolean,
    private val saveRemember: () -> Unit,
    private val onAsk: () -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private class Round {
        val latch = CountDownLatch(1)
        @Volatile var allow = false
    }

    @Volatile private var allowedSession = false
    /** "Cancelar" vale também para o pedido que ainda estava a caminho (a pergunta aparece ao abrir o player) */
    @Volatile private var refusedAt: Long? = null
    private var round: Round? = null

    fun allowedNow(): Boolean = allowedSession || !metered() || remembered()

    /** Espera a resposta (no máximo [timeoutMs]); true = pode baixar. Bloqueia: não chamar na thread principal. */
    fun await(timeoutMs: Long): Boolean {
        if (allowedNow()) return true
        if (refusedAt?.let { now() - it < REFUSAL_MS } == true) return false
        var ask = false
        val r = synchronized(this) {
            round ?: Round().also { round = it; ask = true }
        }
        if (ask) onAsk()
        if (!r.latch.await(timeoutMs, TimeUnit.MILLISECONDS)) {
            synchronized(this) { if (round === r) round = null }
            return false
        }
        return r.allow
    }

    fun answer(allow: Boolean, remember: Boolean) {
        if (allow) {
            allowedSession = true
            if (remember) saveRemember()
        } else {
            refusedAt = now()
        }
        val r = synchronized(this) { round.also { round = null } } ?: return
        r.allow = allow
        r.latch.countDown()
    }

    private companion object {
        const val REFUSAL_MS = 10_000L
    }
}

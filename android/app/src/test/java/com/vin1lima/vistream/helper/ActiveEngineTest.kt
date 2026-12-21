package com.vin1lima.vistream.helper

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Relógio à mão: as tarefas só rodam quando o teste manda. */
private class ManualScheduler : Scheduler {
    val tasks = mutableListOf<Pair<Long, Runnable>>()
    override fun post(delayMs: Long, task: Runnable) {
        tasks += delayMs to task
    }
    override fun cancel(task: Runnable) {
        tasks.removeAll { it.second === task }
    }
    fun runAll() = tasks.toList().also { tasks.clear() }.forEach { it.second.run() }
}

class ActiveEngineTest {
    private val inner = FakeEngine()
    private val active = mutableListOf<Boolean>()
    private val scheduler = ManualScheduler()
    private val engine = ActiveEngine(inner, { active += it }, scheduler, backgroundPauseMs = 600_000)

    @Test fun ligaEDesligaOServico() {
        val hash = engine.add(TorrentInput.Magnet("m"))
        engine.remove(hash)
        assertEquals(listOf(true, false), active)
    }

    // [RF 3] player em segundo plano por 10 min: o torrent para (nem baixa nem envia) e o serviço sai
    @Test fun dezMinutosNoFundoPausa() {
        engine.add(TorrentInput.Magnet("m"))
        engine.playerBackground()
        assertEquals(600_000L, scheduler.tasks.single().first)
        assertFalse(inner.paused)
        scheduler.runAll()
        assertTrue(inner.paused)
        assertEquals(listOf(true, false), active)
    }

    @Test fun voltarAntesNaoPausa() {
        engine.add(TorrentInput.Magnet("m"))
        engine.playerBackground()
        engine.playerForeground()
        assertTrue(scheduler.tasks.isEmpty())
        assertFalse(inner.paused)
        assertEquals(listOf(true), active)
    }

    @Test fun voltarDepoisContinua() {
        engine.add(TorrentInput.Magnet("m"))
        engine.playerBackground()
        scheduler.runAll()
        engine.playerForeground()
        assertFalse(inner.paused)
        assertEquals(listOf(true, false, true), active)
    }

    @Test fun semTorrentNaoFazNada() {
        engine.playerBackground()
        scheduler.runAll()
        assertFalse(inner.paused)
        assertTrue(active.isEmpty())
    }

    // outro vídeo começa (pela notificação ou pelo próximo episódio): o torrent volta a baixar
    @Test fun adicionarDepoisDaPausaContinua() {
        engine.add(TorrentInput.Magnet("m"))
        engine.playerBackground()
        scheduler.runAll()
        engine.add(TorrentInput.Magnet("m"))
        assertFalse(inner.paused)
        assertEquals(listOf(true, false, true), active)
    }
}

package com.vin1lima.vistream.helper

/** Agenda e cancela tarefas (no app, um Handler; nos testes, à mão). */
interface Scheduler {
    fun post(delayMs: Long, task: Runnable)
    fun cancel(task: Runnable)
}

/**
 * O motor com o que o celular precisa em volta: avisa quando passa a haver (ou deixa de haver)
 * torrent baixando, para ligar e desligar o serviço; e, com o player em segundo plano por
 * [backgroundPauseMs], pausa o torrent (nem baixa nem envia) até o player voltar — no PC o ajudante
 * para sozinho quando a página some; no celular quem diz é o player.
 */
class ActiveEngine(
    private val inner: Engine,
    private val onActive: (Boolean) -> Unit,
    private val scheduler: Scheduler,
    private val backgroundPauseMs: Long,
) : Engine by inner {
    private var current: String? = null
    private var paused = false
    /** o que o serviço sabe agora (para não ligar nem desligar duas vezes) */
    private var announced = false

    private val pauseTask = Runnable { pauseNow() }

    private fun announce(active: Boolean) {
        if (announced == active) return
        announced = active
        onActive(active)
    }

    @Synchronized
    override fun add(input: TorrentInput): String = inner.add(input).also {
        if (paused) {
            inner.resume()
            paused = false
        }
        current = it
        announce(true)
    }

    @Synchronized
    override fun remove(hash: String) {
        inner.remove(hash)
        if (hash == current) {
            current = null
            announce(false)
        }
    }

    /** O player foi para o fundo (botão início, outro app, tela apagada). */
    fun playerBackground() {
        scheduler.cancel(pauseTask)
        scheduler.post(backgroundPauseMs, pauseTask)
    }

    /** O player voltou: o torrent continua de onde estava. */
    @Synchronized
    fun playerForeground() {
        scheduler.cancel(pauseTask)
        if (!paused) return
        inner.resume()
        paused = false
        if (current != null) announce(true)
    }

    @Synchronized
    private fun pauseNow() {
        if (current == null || paused) return
        inner.pause()
        paused = true
        announce(false)
    }
}

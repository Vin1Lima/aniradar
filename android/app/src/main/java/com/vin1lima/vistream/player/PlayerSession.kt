package com.vin1lima.vistream.player

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper

/** O vídeo aberto no player, como a página o abriu (PlayerSession de src/lib/desktop.ts). */
data class PlayerSession(
    val title: String,
    val detail: String? = null,
    val notice: String? = null,
    val next: String? = null,
    val searching: Boolean = false,
    val resumeKey: String? = null,
)

/** O que tocar (o argumento de mpv.play em src/lib/desktop.ts). */
data class PlayOptions(
    val url: String,
    val title: String,
    val subFiles: List<String> = emptyList(),
    val resumeKey: String? = null,
    val start: Double? = null,
    /** "Preferir dublado": começa no áudio em português */
    val dub: Boolean = false,
    /** aparência da legenda */
    val sub: SubStyle = SubStyle(),
)

/** Eventos do player para a página (o plugin os repassa como 'mpv' e 'progress'). */
interface PlayerEvents {
    fun started()
    fun closed()
    fun error(message: String)
    fun next()
    fun progress(key: String, time: Double, duration: Double?)
}

/**
 * Liga o plugin à tela do player. Tudo roda na thread principal. Um `stop` seguido de um
 * `prepare` (troca de episódio) reaproveita a tela aberta em vez de fechar e abrir de novo.
 */
object PlayerBus {
    private const val CLOSE_DELAY_MS = 600L

    private val main = Handler(Looper.getMainLooper())
    var events: PlayerEvents? = null
    internal var session: PlayerSession? = null
        private set
    internal var pending: PlayOptions? = null
        private set

    /** o vídeo que está tocando, com a última posição (se a tela for recriada, volta daqui) */
    internal var current: PlayOptions? = null
        private set
    /** trechos de pular; só valem para o vídeo com o mesmo título */
    internal var skip: SkipData? = null
        private set
    private var activity: PlayerActivity? = null
    private var closing: Runnable? = null

    fun prepare(context: Context, s: PlayerSession) = main.post {
        cancelClose()
        session = s
        activity?.showSession(s) ?: open(context)
    }

    fun play(context: Context, opts: PlayOptions) = main.post {
        cancelClose()
        pending = opts
        if (session == null) session = PlayerSession(opts.title, resumeKey = opts.resumeKey)
        activity?.play(opts) ?: open(context)
    }

    /** Chegam depois do pedido de tocar (a busca não atrasa o vídeo); a tela olha a cada segundo. */
    fun parts(data: SkipData) = main.post { skip = data }

    /** Fechado pela página: some sem avisar 'closed' (como o mpv no PC). */
    fun stop() = main.post {
        val a = activity ?: return@post
        a.halt()
        cancelClose()
        closing = Runnable {
            closing = null
            session = null
            skip = null
            pending = null
            current = null
            activity = null
            a.finishByApp()
        }.also { main.postDelayed(it, CLOSE_DELAY_MS) }
    }

    /**
     * O ajudante quer baixar fora do Wi-Fi: a pergunta aparece no player. Se ele não está aberto (torrent
     * adicionado na página Torrents), abre para perguntar; se está abrindo, ele pergunta ao aparecer.
     */
    fun askMobileData(context: Context) = main.post {
        val a = activity
        if (a != null) a.askMobileData()
        else if (session == null) {
            session = PlayerSession("Novo torrent")
            open(context)
        }
    }

    fun show(context: Context) = main.post {
        if (activity != null) open(context)
    }

    private fun cancelClose() {
        closing?.let { main.removeCallbacks(it) }
        closing = null
    }

    private fun open(context: Context) {
        context.startActivity(
            Intent(context, PlayerActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT),
        )
    }

    internal fun attach(a: PlayerActivity) {
        activity = a
    }

    /** O vídeo começou a tocar: o pedido já foi atendido. */
    internal fun consumed(opts: PlayOptions) {
        if (pending === opts) pending = null
        current = opts
    }

    internal fun savePosition(seconds: Double) {
        current = current?.copy(start = seconds)
    }

    /** A tela saiu: se foi fechada de vez, esquece o vídeo; se o Android só a recriou, guarda. */
    internal fun detach(a: PlayerActivity, finishing: Boolean) {
        if (activity !== a) return
        activity = null
        if (finishing) {
            session = null
            skip = null
            pending = null
            current = null
        }
    }
}

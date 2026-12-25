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
    /** como se apresentar ao servidor do vídeo: os do Blogger só atendem quem pediu o endereço */
    val ua: String? = null,
    /** de que página dizer que veio: alguns servidores só entregam o vídeo assim */
    val referer: String? = null,
    /** é uma lista de pedaços (HLS), mesmo que o endereço não termine em .m3u8 */
    val hls: Boolean = false,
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
    /** o que está aberto e o que foi pedido: as decisões ficam lá, sem o Android, para dar para testar */
    private val state = BusState()
    internal val session get() = state.session
    internal val pending get() = state.pending
    internal val current get() = state.current
    internal val skip get() = state.skip
    private var activity: PlayerActivity? = null
    private var closing: Runnable? = null

    fun prepare(context: Context, s: PlayerSession) = main.post {
        cancelClose()
        state.prepare(s)
        activity?.showSession(s) ?: open(context)
    }

    fun play(context: Context, opts: PlayOptions) = main.post {
        cancelClose()
        state.play(opts)
        activity?.play(opts) ?: open(context)
    }

    /** Chegam depois do pedido de tocar (a busca não atrasa o vídeo); a tela olha a cada segundo. */
    fun parts(data: SkipData) = main.post { state.skip = data }

    /** Fechado pela página: some sem avisar 'closed' (como o mpv no PC). */
    fun stop() = main.post {
        val a = activity
        if (a == null) {
            // a tela ainda está abrindo: ela fecha ao ligar (ver attach), em vez de ficar em "Carregando…"
            state.stopUnattached()
            return@post
        }
        a.halt()
        cancelClose()
        closing = Runnable {
            closing = null
            state.clear()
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
        else if (state.session == null) {
            state.prepare(PlayerSession("Novo torrent"))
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

    /** false: a página mandou parar antes de a tela ligar; ela fecha sem mostrar nada. */
    internal fun attach(a: PlayerActivity): Boolean {
        if (!state.attach()) return false
        activity = a
        return true
    }

    /** O vídeo começou a tocar: o pedido já foi atendido. */
    internal fun consumed(opts: PlayOptions) = state.consumed(opts)

    internal fun savePosition(seconds: Double) = state.savePosition(seconds)

    /** A tela saiu: se foi fechada de vez, esquece o vídeo; se o Android só a recriou, guarda. */
    internal fun detach(a: PlayerActivity, finishing: Boolean) {
        if (activity !== a) return
        activity = null
        if (finishing) state.clear()
    }
}

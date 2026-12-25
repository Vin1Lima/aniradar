package com.vin1lima.vistream.player

/**
 * O que o PlayerBus guarda e decide, sem nada do Android (dá para testar na JVM): o vídeo aberto, o
 * pedido de tocar e o "parar" que chega antes de a tela ligar.
 */
internal class BusState {
    var session: PlayerSession? = null
        private set
    var pending: PlayOptions? = null
        private set

    /** o vídeo que está tocando, com a última posição (se a tela for recriada, volta daqui) */
    var current: PlayOptions? = null
        private set

    /** trechos de pular; só valem para o vídeo com o mesmo título */
    var skip: SkipData? = null

    /** a página mandou parar sem tela ligada: a que ligar sem um pedido novo fecha em seguida */
    private var stopped = false

    fun prepare(s: PlayerSession) {
        stopped = false
        session = s
    }

    fun play(opts: PlayOptions) {
        stopped = false
        pending = opts
        if (session == null) session = PlayerSession(opts.title, resumeKey = opts.resumeKey)
    }

    /**
     * Parar com a tela ainda abrindo (ex.: o torrent falha na hora, por pouco espaço). Antes o pedido
     * se perdia: a tela abria e ficava em "Carregando o vídeo…" para sempre, com o erro da página
     * escondido atrás, e o vídeo que sobrava em [pending] podia tocar na tela seguinte.
     */
    fun stopUnattached() {
        clear()
        stopped = true
    }

    /** A tela ligou. false: a página já mandou parar, é para fechar em vez de mostrar. */
    fun attach(): Boolean = !stopped

    /** O vídeo começou a tocar: o pedido já foi atendido. */
    fun consumed(opts: PlayOptions) {
        if (pending === opts) pending = null
        current = opts
    }

    fun savePosition(seconds: Double) {
        current = current?.copy(start = seconds)
    }

    fun clear() {
        session = null
        skip = null
        pending = null
        current = null
    }
}

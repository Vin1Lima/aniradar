package com.vin1lima.vistream.player

import android.app.AlertDialog
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.vin1lima.vistream.R
import com.vin1lima.vistream.helper.HelperRuntime

/** O player do celular: tela cheia, controles do Media3 (faixas, velocidade, ±10 s) e os cartões do app. */
@OptIn(UnstableApi::class)
class PlayerActivity : AppCompatActivity() {
    private lateinit var player: ExoPlayer
    private lateinit var view: PlayerView
    private lateinit var top: View
    private lateinit var title: TextView
    private lateinit var detail: TextView
    private lateinit var notice: TextView
    private lateinit var nextButton: Button
    private lateinit var status: View
    private lateinit var statusTitle: TextView
    private lateinit var upNext: View
    private lateinit var upNextTitle: TextView
    private lateinit var endCard: View
    private lateinit var endTitle: TextView
    private lateinit var endDetail: TextView
    private lateinit var endNext: Button
    private lateinit var endCancel: Button
    private lateinit var errorCard: View
    private lateinit var errorText: TextView

    private val handler = Handler(Looper.getMainLooper())
    private var session: PlayerSession? = null
    private var playing: PlayOptions? = null
    private var started = false
    private var dismissed = false
    private var countdown: Int? = null
    private var byApp = false
    private var resumeOnStart = false
    private var asking: AlertDialog? = null

    private val everySecond = object : Runnable {
        override fun run() {
            updateUpNext()
            countdown?.let { c ->
                if (c <= 1) {
                    countdown = null
                    goNext()
                } else {
                    countdown = c - 1
                    showEnd()
                }
            }
            handler.postDelayed(this, 1000)
        }
    }

    private val everyProgress = object : Runnable {
        override fun run() {
            sendProgress()
            handler.postDelayed(this, PROGRESS_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_player)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        view = findViewById(R.id.player_view)
        top = findViewById(R.id.player_top)
        title = findViewById(R.id.player_title)
        detail = findViewById(R.id.player_detail)
        notice = findViewById(R.id.player_notice)
        nextButton = findViewById(R.id.player_next)
        status = findViewById(R.id.player_status)
        statusTitle = findViewById(R.id.player_status_title)
        upNext = findViewById(R.id.player_upnext)
        upNextTitle = findViewById(R.id.player_upnext_title)
        endCard = findViewById(R.id.player_end)
        endTitle = findViewById(R.id.player_end_title)
        endDetail = findViewById(R.id.player_end_detail)
        endNext = findViewById(R.id.player_end_next)
        endCancel = findViewById(R.id.player_end_cancel)
        errorCard = findViewById(R.id.player_error)
        errorText = findViewById(R.id.player_error_text)

        player = ExoPlayer.Builder(this)
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(10_000)
            .build()
        player.setWakeMode(C.WAKE_MODE_NETWORK)
        // legenda em português liga sozinha quando o vídeo tem uma
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .setPreferredTextLanguage("pt")
            .build()
        player.addListener(listener)
        view.player = player
        view.setShowNextButton(false)
        view.setShowPreviousButton(false)
        view.setShowSubtitleButton(true)
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
        view.setControllerVisibilityListener(
            PlayerView.ControllerVisibilityListener { visibility -> top.visibility = visibility },
        )

        nextButton.setOnClickListener { goNext() }
        findViewById<Button>(R.id.player_upnext_watch).setOnClickListener { goNext() }
        findViewById<View>(R.id.player_upnext_dismiss).setOnClickListener {
            dismissed = true
            updateUpNext()
        }
        endNext.setOnClickListener { goNext() }
        endCancel.setOnClickListener {
            dismissed = true
            countdown = null
            showEnd()
        }
        findViewById<Button>(R.id.player_end_again).setOnClickListener {
            endCard.visibility = View.GONE
            countdown = null
            player.seekTo(0)
            player.play()
        }
        findViewById<Button>(R.id.player_end_back).setOnClickListener { finish() }
        findViewById<Button>(R.id.player_error_back).setOnClickListener { finish() }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = finish()
        })

        PlayerBus.attach(this)
        PlayerBus.session?.let { showSession(it) }
        (PlayerBus.pending ?: PlayerBus.current)?.let { play(it) }
        handler.post(everySecond)
    }

    // ---- chamado pelo PlayerBus ----

    fun showSession(s: PlayerSession) {
        val newVideo = session?.title != s.title
        session = s
        if (newVideo) {
            started = false
            dismissed = false
            countdown = null
            endCard.visibility = View.GONE
            errorCard.visibility = View.GONE
            upNext.visibility = View.GONE
        }
        title.text = s.title
        detail.text = s.detail.orEmpty()
        detail.visibility = if (s.detail.isNullOrEmpty()) View.GONE else View.VISIBLE
        notice.text = s.notice.orEmpty()
        notice.visibility = if (s.notice.isNullOrEmpty()) View.GONE else View.VISIBLE
        nextButton.visibility = if (s.next.isNullOrEmpty()) View.GONE else View.VISIBLE
        if (!started) {
            statusTitle.text = if (s.searching) "Procurando a melhor versão…" else "Carregando o vídeo…"
            status.visibility = View.VISIBLE
        }
        askMobileData()
    }

    fun play(opts: PlayOptions) {
        if (!MobileData.gate(this).allowedNow()) {
            askMobileData()
            return
        }
        PlayerBus.consumed(opts)
        playing = opts
        started = false
        errorCard.visibility = View.GONE
        endCard.visibility = View.GONE
        status.visibility = View.VISIBLE
        statusTitle.text = "Carregando o vídeo…"
        val subs = opts.subFiles.map { url ->
            // o nome do arquivo (no torrent, pelo ajudante) dá o formato e o idioma da legenda
            val name = helperFile(url)?.let { (hash, index) -> HelperRuntime.fileName(hash, index) }
                ?: Uri.parse(url).lastPathSegment.orEmpty()
            val info = subtitleInfo(name)
            MediaItem.SubtitleConfiguration.Builder(Uri.parse(url))
                .setMimeType(info.mimeType)
                .setLanguage(info.language)
                .setLabel(info.label)
                .build()
        }
        val item = MediaItem.Builder().setUri(opts.url).setSubtitleConfigurations(subs).build()
        player.setMediaSource(
            Loading.mediaSourceFactory(this, opts.url).createMediaSource(item),
            ((opts.start ?: 0.0) * 1000).toLong(),
        )
        player.prepare()
        player.playWhenReady = true
        handler.removeCallbacks(everyProgress)
        handler.postDelayed(everyProgress, PROGRESS_MS)
    }

    /** A página fechou o vídeo (troca de episódio ou Parar): para já, a tela fecha logo depois. */
    fun halt() {
        sendProgress()
        handler.removeCallbacks(everyProgress)
        player.stop()
        playing = null
        started = false
        status.visibility = View.VISIBLE
        statusTitle.text = "Carregando o vídeo…"
    }

    fun finishByApp() {
        byApp = true
        finish()
    }

    // ---- dados móveis ----

    /**
     * Fora do Wi-Fi, pergunta antes de baixar ou tocar. A resposta vale também para o ajudante, que
     * segura o torrent até ela (MobileData): nada baixa antes de "Assistir".
     */
    fun askMobileData() {
        val gate = MobileData.gate(this)
        if (gate.allowedNow() || asking != null) return
        val remember = CheckBox(this).apply {
            text = "Lembrar a escolha"
            setPadding(48, 24, 48, 0)
        }
        asking = AlertDialog.Builder(this)
            .setTitle("Assistir pelos dados móveis?")
            .setMessage("Você está fora do Wi-Fi. Um episódio pode gastar de 300 MB a 1,5 GB do seu plano.")
            .setView(remember)
            .setCancelable(false)
            .setPositiveButton("Assistir") { _, _ ->
                asking = null
                gate.answer(allow = true, remember = remember.isChecked)
                (PlayerBus.pending ?: PlayerBus.current)?.let { play(it) }
            }
            .setNegativeButton("Cancelar") { _, _ ->
                asking = null
                gate.answer(allow = false, remember = false)
                finish()
            }
            .show()
    }

    // ---- eventos do player ----

    private val listener = object : Player.Listener {
        override fun onRenderedFirstFrame() {
            if (started) return
            started = true
            status.visibility = View.GONE
            PlayerBus.events?.started()
        }

        override fun onPlaybackStateChanged(state: Int) {
            if (state == Player.STATE_READY && !started && player.videoFormat == null) {
                // só áudio: não há primeiro quadro
                onRenderedFirstFrame()
            }
            if (state == Player.STATE_ENDED) {
                sendProgress()
                countdown = if (hasNext() && !dismissed) AUTO_NEXT_SECS else null
                showEnd()
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val message = when (error.errorCode) {
                PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
                PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
                PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES ->
                    "Este celular não consegue tocar o formato deste vídeo. Escolha outra versão."
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
                    "A conexão com o vídeo caiu."
                else -> error.localizedMessage ?: "Não deu para tocar este vídeo."
            }
            status.visibility = View.GONE
            errorText.text = message
            errorCard.visibility = View.VISIBLE
            PlayerBus.events?.error(message)
        }
    }

    // ---- próximo episódio ----

    private fun hasNext() = !session?.next.isNullOrEmpty()

    private fun goNext() {
        if (!hasNext()) return
        countdown = null
        endCard.visibility = View.GONE
        upNext.visibility = View.GONE
        sendProgress()
        PlayerBus.events?.next()
    }

    private fun updateUpNext() {
        val duration = player.duration.takeIf { it != C.TIME_UNSET } ?: 0L
        val remaining = (duration - player.currentPosition) / 1000
        val show = hasNext() && started && !dismissed && duration > 0 &&
            player.playbackState != Player.STATE_ENDED && remaining <= UP_NEXT_SECS
        upNextTitle.text = session?.next.orEmpty()
        upNext.visibility = if (show) View.VISIBLE else View.GONE
    }

    private fun showEnd() {
        if (player.playbackState != Player.STATE_ENDED) return
        upNext.visibility = View.GONE
        endTitle.text = if (hasNext()) "Fim do episódio" else "Fim"
        val c = countdown
        endDetail.text = if (hasNext()) "Próximo: ${session?.next}" + (if (c != null) " · começa em $c s" else "") else ""
        endDetail.visibility = if (hasNext()) View.VISIBLE else View.GONE
        endNext.visibility = if (hasNext()) View.VISIBLE else View.GONE
        endCancel.visibility = if (c != null) View.VISIBLE else View.GONE
        endCard.visibility = View.VISIBLE
    }

    // ---- posição ----

    private fun sendProgress() {
        val opts = playing ?: return
        if (!started) return
        val time = player.currentPosition / 1000.0
        val duration = player.duration.takeIf { it != C.TIME_UNSET }?.let { it / 1000.0 }
        PlayerBus.savePosition(time)
        PlayerBus.events?.progress(opts.resumeKey ?: session?.resumeKey ?: opts.title, time, duration)
    }

    // ---- ciclo de vida ----

    override fun onStart() {
        super.onStart()
        if (resumeOnStart) player.play()
        resumeOnStart = false
    }

    /** Segundo plano ou tela apagada: pausa, mas não recomeça o vídeo ao voltar. */
    override fun onStop() {
        super.onStop()
        if (isChangingConfigurations) return
        resumeOnStart = player.playWhenReady
        player.pause()
        sendProgress()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        // a tela fechou com a pergunta aberta (a página parou o vídeo): o torrent que esperava não entra
        asking?.let {
            it.dismiss()
            asking = null
            MobileData.gate(this).answer(allow = false, remember = false)
        }
        if (isFinishing) sendProgress()
        PlayerBus.detach(this, isFinishing)
        player.release()
        super.onDestroy()
        if (isFinishing && !byApp) PlayerBus.events?.closed()
    }

    companion object {
        private const val PROGRESS_MS = 15_000L
        private const val UP_NEXT_SECS = 40
        private const val AUTO_NEXT_SECS = 10
    }
}

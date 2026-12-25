package com.vin1lima.vistream.player

import android.Manifest
import android.app.AlertDialog
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.text.Cue
import androidx.media3.common.text.CueGroup
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.extractor.metadata.Chapter
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView
import com.vin1lima.vistream.R
import com.vin1lima.vistream.helper.HelperRuntime
import com.vin1lima.vistream.helper.HelperService
import com.vin1lima.vistream.helper.TorrentStatusInfo
import java.util.concurrent.Executors

/** O player do celular: tela cheia, controles do Media3 (±10 s), o painel "Áudio e legenda" e os cartões do app. */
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
    private lateinit var statusDetail: TextView
    private lateinit var stall: TextView
    private lateinit var skipButton: Button
    private lateinit var upNext: View
    private lateinit var upNextTitle: TextView
    private lateinit var endCard: View
    private lateinit var endTitle: TextView
    private lateinit var endDetail: TextView
    private lateinit var endNext: Button
    private lateinit var endCancel: Button
    private lateinit var errorCard: View
    private lateinit var errorText: TextView
    private lateinit var tracksPanel: View
    private lateinit var tracksCard: View
    private lateinit var tracksAudio: LinearLayout
    private lateinit var tracksText: LinearLayout
    private lateinit var tracksSpeed: LinearLayout

    private val handler = Handler(Looper.getMainLooper())
    private var session: PlayerSession? = null
    private var playing: PlayOptions? = null
    /** já olhou os idiomas de áudio deste vídeo (para a legenda com "Preferir dublado") */
    private var languagesChecked = false
    private var started = false
    /** a pessoa pediu o próximo: o episódio aberto está de saída (pausado, sem controles, não avisa mais nada) */
    private var leaving = false
    /** desde quando o player espera por mais vídeo; 0 = não está esperando */
    private var bufferingSince = 0L
    private var dismissed = false
    private var countdown: Int? = null
    /** já contou como visto ao passar para o próximo: a posição não é mais mandada */
    private var passed = false
    /** capítulos do arquivo aberto */
    private var chapters: List<ChapterMark> = emptyList()
    /** trechos já pulados sozinhos neste vídeo: dá para voltar e ver */
    private val autoSkipped = mutableSetOf<FittedPart>()
    /** o último pulado sozinho, enquanto o botão oferece voltar */
    private var undo: FittedPart? = null
    private var undoUntil = 0L
    private var byApp = false
    private var resumeOnStart = false
    private var asking: AlertDialog? = null
    /** quando o vídeo atual foi pedido (para a linha de carregamento do torrent) */
    private var playStartedAt = 0L
    /** consultas ao torrent, fora da linha principal; [asked]: uma ainda não respondeu */
    private val background = Executors.newSingleThreadExecutor()
    private var asked = false

    private val everySecond = object : Runnable {
        override fun run() {
            updateSkip()
            updateUpNext()
            updateLoadingDetail()
            updateScreen()
            // com o app no fundo a contagem espera: o próximo episódio não começa sem ninguém vendo
            countdown?.takeIf { visible() }?.let { c ->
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

    /** o painel de faixas fecha sozinho depois de [TRACKS_IDLE_MS] sem toque */
    private val closeTracks = Runnable { hideTracks() }

    private val everyProgress = object : Runnable {
        override fun run() {
            sendProgress()
            handler.postDelayed(this, PROGRESS_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // deitado; no Android 8.0 tela translúcida não pode fixar a orientação (o sistema dá erro)
        if (Build.VERSION.SDK_INT != Build.VERSION_CODES.O) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        setContentView(R.layout.activity_player)
        askNotifications()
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
        statusDetail = findViewById(R.id.player_status_detail)
        stall = findViewById(R.id.player_stall)
        skipButton = findViewById(R.id.player_skip)
        upNext = findViewById(R.id.player_upnext)
        upNextTitle = findViewById(R.id.player_upnext_title)
        endCard = findViewById(R.id.player_end)
        endTitle = findViewById(R.id.player_end_title)
        endDetail = findViewById(R.id.player_end_detail)
        endNext = findViewById(R.id.player_end_next)
        endCancel = findViewById(R.id.player_end_cancel)
        errorCard = findViewById(R.id.player_error)
        errorText = findViewById(R.id.player_error_text)
        tracksPanel = findViewById(R.id.player_tracks_panel)
        tracksCard = findViewById(R.id.player_tracks_card)
        tracksAudio = findViewById(R.id.player_tracks_audio)
        tracksText = findViewById(R.id.player_tracks_text)
        tracksSpeed = findViewById(R.id.player_tracks_speed)

        player = ExoPlayer.Builder(this)
            .setLoadControl(Loading.loadControl())
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(10_000)
            // uma ligação ou outro app com som pausa o vídeo; tirar o fone também
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),
                true,
            )
            .setHandleAudioBecomingNoisy(true)
            .build()
        player.setWakeMode(C.WAKE_MODE_NETWORK)
        // legenda em português liga sozinha quando o vídeo tem uma
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .setPreferredTextLanguage("pt")
            .build()
        player.addListener(listener)
        view.player = player
        // depois do PlayerView, que desenha as falas como vieram
        player.addListener(raiseCues)
        view.setShowNextButton(false)
        view.setShowPreviousButton(false)
        // áudio, legenda e velocidade ficam no painel do app: sem o CC e a engrenagem do Media3
        view.setShowSubtitleButton(false)
        hideSettingsButton()
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
        view.setControllerVisibilityListener(
            PlayerView.ControllerVisibilityListener { visibility ->
                // com um cartão na tela os controles saem, mas o título fica (ver updateControls)
                top.visibility = if (view.useController) visibility else View.VISIBLE
                hideSettingsButton()
            },
        )
        findViewById<View>(R.id.player_tracks_button).setOnClickListener { showTracks() }
        tracksPanel.setOnClickListener { hideTracks() }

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
            card(endCard, false)
            countdown = null
            player.seekTo(0)
            player.play()
        }
        findViewById<Button>(R.id.player_end_back).setOnClickListener { finish() }
        findViewById<Button>(R.id.player_error_retry).setOnClickListener { retry() }
        findViewById<Button>(R.id.player_error_back).setOnClickListener { finish() }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (tracksPanel.visibility == View.VISIBLE) hideTracks() else finish()
            }
        })

        // a tela abre com "Carregando o vídeo…": já sem os controles do Media3
        updateControls()
        // a página mandou parar com a tela ainda abrindo (ex.: pouco espaço): não há o que mostrar
        if (!PlayerBus.attach(this)) {
            finishByApp()
            return
        }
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
            autoSkipped.clear()
            undo = null
            skipButton.visibility = View.GONE
            card(endCard, false)
            card(errorCard, false)
            upNext.visibility = View.GONE
        }
        title.text = s.title
        detail.text = s.detail.orEmpty()
        detail.visibility = if (s.detail.isNullOrEmpty()) View.GONE else View.VISIBLE
        notice.text = s.notice.orEmpty()
        notice.visibility = if (s.notice.isNullOrEmpty()) View.GONE else View.VISIBLE
        nextButton.visibility = if (s.next.isNullOrEmpty()) View.GONE else View.VISIBLE
        if (!started) {
            // outra versão no lugar da que deu erro
            card(errorCard, false)
            statusTitle.text = if (s.searching) "Procurando a melhor versão…" else "Carregando o vídeo…"
            card(status, true)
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
        playStartedAt = SystemClock.elapsedRealtime()
        started = false
        leaving = false
        passed = false
        chapters = emptyList()
        styleSubtitles(opts.sub)
        hideTracks()
        stall.visibility = View.GONE
        card(status, true)
        card(errorCard, false)
        card(endCard, false)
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
        val item = MediaItem.Builder().setUri(opts.url).setSubtitleConfigurations(subs)
            // há site que dá à lista de pedaços o nome de uma imagem: sem isto o player não saberia o que é
            .apply { if (opts.hls) setMimeType(MimeTypes.APPLICATION_M3U8) }
            .build()
        languagesChecked = false
        // legenda em português liga sozinha; com "Preferir dublado", começa no áudio em português.
        // O que foi escolhido no painel vale só para o vídeo anterior.
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .setPreferredAudioLanguages(*(if (opts.dub) arrayOf("pt", "pob") else emptyArray()))
            .setPreferredTextLanguage("pt")
            .setIgnoredTextSelectionFlags(0)
            .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
            .clearOverridesOfType(C.TRACK_TYPE_TEXT)
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
            .build()
        player.setMediaSource(
            Loading.mediaSourceFactory(this, opts).createMediaSource(item),
            ((opts.start ?: 0.0) * 1000).toLong(),
        )
        player.prepare()
        // o torrent pode ficar pronto com o app no fundo: o vídeo só começa quando a pessoa voltar
        player.playWhenReady = visible()
        resumeOnStart = !visible()
        handler.removeCallbacks(everyProgress)
        handler.postDelayed(everyProgress, PROGRESS_MS)
    }

    /** Sempre todos os ajustes: o vídeo seguinte volta ao normal se a pessoa desfez a escolha. */
    private fun styleSubtitles(s: SubStyle) {
        val subs = view.subtitleView ?: return
        if (s.size == 1f) subs.setUserDefaultTextSize()
        else subs.setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * s.size)
        subs.setBottomPaddingFraction(if (s.raised) RAISED_PADDING else SubtitleView.DEFAULT_BOTTOM_PADDING_FRACTION)
        if (s.painted) {
            subs.setStyle(
                CaptionStyleCompat(
                    s.color ?: Color.WHITE,
                    s.back ?: Color.TRANSPARENT,
                    Color.TRANSPARENT,
                    if (s.back == null) CaptionStyleCompat.EDGE_TYPE_OUTLINE else CaptionStyleCompat.EDGE_TYPE_NONE,
                    Color.BLACK,
                    null,
                ),
            )
        } else {
            subs.setUserDefaultStyle()
        }
        subs.setApplyEmbeddedStyles(!s.force)
        // o tamanho escolhido vale em toda legenda, como no PC
        subs.setApplyEmbeddedFontSizes(!s.force && s.size == 1f)
    }

    private val raiseCues = object : Player.Listener {
        override fun onCues(cueGroup: CueGroup) {
            val s = playing?.sub ?: return
            if (!s.raised || !s.force) return
            view.subtitleView?.setCues(
                cueGroup.cues.map { cue ->
                    if (cue.lineType != Cue.LINE_TYPE_FRACTION) cue
                    else cue.buildUpon().setLine(raisedLine(cue.line, cue.lineAnchor == Cue.ANCHOR_TYPE_END), Cue.LINE_TYPE_FRACTION).build()
                },
            )
        }
    }

    /** A página fechou o vídeo (troca de episódio ou Parar): para já, a tela fecha logo depois. */
    fun halt() {
        sendProgress()
        handler.removeCallbacks(everyProgress)
        player.stop()
        playing = null
        started = false
        leaving = false
        resumeOnStart = false
        stall.visibility = View.GONE
        card(status, true)
        statusTitle.text = "Carregando o vídeo…"
    }

    fun finishByApp() {
        byApp = true
        finish()
    }

    /**
     * Android 13+: notificação só com permissão. Pede uma vez, no primeiro vídeo, para a pessoa ver
     * o "ViStream baixando…" quando o download continua com o app no fundo.
     */
    private fun askNotifications() {
        if (Build.VERSION.SDK_INT < 33) return
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
        val prefs = getSharedPreferences("vistream", MODE_PRIVATE)
        if (prefs.getBoolean(KEY_NOTIFICATIONS_ASKED, false)) return
        prefs.edit().putBoolean(KEY_NOTIFICATIONS_ASKED, true).apply()
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) HelperService.refresh(this)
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
            if (!reportsStart(started, leaving)) return
            started = true
            // o aviso de download lento conta a espera a partir daqui, não a do carregamento
            if (bufferingSince != 0L) bufferingSince = SystemClock.elapsedRealtime()
            card(status, false)
            PlayerBus.events?.started()
        }

        override fun onTracksChanged(tracks: Tracks) {
            if (!started) failIfUnplayable(tracks)
            checkLanguages(tracks)
            chapters = chaptersOf(tracks)
            if (tracksPanel.visibility == View.VISIBLE) renderTracks()
        }

        override fun onPlaybackStateChanged(state: Int) {
            // há quanto tempo espera por mais vídeo: o aviso do torrent que parou no meio sai assim que volta a tocar
            if (state != Player.STATE_BUFFERING) {
                bufferingSince = 0L
                stall.visibility = View.GONE
            } else if (bufferingSince == 0L) bufferingSince = SystemClock.elapsedRealtime()
            if (state == Player.STATE_READY && reportsStart(started, leaving) && player.videoFormat == null) {
                // imagem que o celular não toca também chega aqui sem quadro: não é "só áudio"
                if (failIfUnplayable(player.currentTracks)) return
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
            // o episódio que a pessoa já deixou: o erro dele não é do próximo, que a página procura
            if (leaving) return
            showError(errorMessage(error.errorCode))
        }
    }

    // ---- painel "Áudio e legenda" ----

    private fun showTracks() {
        tracksCard.layoutParams = tracksCard.layoutParams.apply { width = (view.width * TRACKS_WIDTH).toInt() }
        renderTracks()
        tracksPanel.visibility = View.VISIBLE
        touchTracks()
    }

    private fun hideTracks() {
        handler.removeCallbacks(closeTracks)
        tracksPanel.visibility = View.GONE
    }

    /** cada toque reinicia a contagem para fechar */
    private fun touchTracks() {
        handler.removeCallbacks(closeTracks)
        handler.postDelayed(closeTracks, TRACKS_IDLE_MS)
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (::tracksPanel.isInitialized && tracksPanel.visibility == View.VISIBLE) touchTracks()
        return super.dispatchTouchEvent(ev)
    }

    private fun trackOptions(type: Int): List<TrackOption> =
        player.currentTracks.groups.withIndex().filter { it.value.type == type }.flatMap { (index, group) ->
            (0 until group.length).map { i ->
                val f = group.getTrackFormat(i)
                TrackOption(
                    group = index,
                    track = i,
                    language = f.language,
                    label = f.label,
                    channels = f.channelCount,
                    forced = f.selectionFlags and C.SELECTION_FLAG_FORCED != 0,
                    supported = group.isTrackSupported(i),
                    selected = group.isTrackSelected(i),
                )
            }
        }

    private fun renderTracks() {
        val textOff = C.TRACK_TYPE_TEXT in player.trackSelectionParameters.disabledTrackTypes
        fillTracks(tracksAudio, audioRows(trackOptions(C.TRACK_TYPE_AUDIO)))
        fillTracks(tracksText, textRows(trackOptions(C.TRACK_TYPE_TEXT), textOff))
        tracksSpeed.removeAllViews()
        val current = player.playbackParameters.speed
        SPEEDS.forEachIndexed { i, s ->
            tracksSpeed.addView(
                TextView(this, null, 0, R.style.PlayerSpeed).apply {
                    text = speedText(s)
                    val on = s == current
                    backgroundTintList = getColorStateList(if (on) R.color.vs_accent else R.color.vs_surface2)
                    setTextColor(getColor(if (on) R.color.vs_bg else R.color.vs_text))
                    setOnClickListener { setSpeed(s) }
                },
                LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    if (i > 0) marginStart = (6 * resources.displayMetrics.density).toInt()
                },
            )
        }
    }

    private fun fillTracks(column: LinearLayout, rows: List<TrackRow>) {
        column.removeAllViews()
        for (row in rows) {
            column.addView(
                RadioButton(this, null, 0, R.style.PlayerTrackRow).apply {
                    text = row.text
                    tag = row.key
                    isChecked = row.selected
                    isEnabled = row.enabled
                    if (!row.enabled) alpha = 0.5f
                    setOnClickListener { clicked ->
                        // marca na hora; a lista é refeita quando o player troca a faixa
                        for (i in 0 until column.childCount) (column.getChildAt(i) as RadioButton).isChecked = column.getChildAt(i) === clicked
                        choose(row)
                    }
                },
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT),
            )
        }
    }

    /** Troca a faixa sem parar o vídeo: só muda a escolha de faixas (nada de prepare, stop ou pause). */
    fun choose(row: TrackRow) {
        touchTracks()
        if (!row.enabled) return
        val params = player.trackSelectionParameters.buildUpon()
        if (row.group < 0) {
            params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
        } else {
            val group = player.currentTracks.groups.getOrNull(row.group) ?: return
            if (row.track !in 0 until group.length) return
            params.setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, row.track))
            if (group.type == C.TRACK_TYPE_TEXT) params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
        }
        player.trackSelectionParameters = params.build()
    }

    fun setSpeed(s: Float) {
        touchTracks()
        player.setPlaybackSpeed(s)
        if (tracksPanel.visibility == View.VISIBLE) renderTracks()
    }

    /** A engrenagem do Media3 não tem opção para sumir: esconde à mão (o controle às vezes a mostra de novo). */
    private fun hideSettingsButton() {
        view.findViewById<View>(androidx.media3.ui.R.id.exo_settings)?.visibility = View.GONE
    }

    /** Com áudio em português tocando e "Preferir dublado", a legenda não liga sozinha (só a forçada). */
    private fun checkLanguages(tracks: Tracks) {
        if (languagesChecked) return
        val audio = tracks.groups.firstOrNull { it.type == C.TRACK_TYPE_AUDIO && it.isSelected } ?: return
        languagesChecked = true
        val playingAudio = (0 until audio.length).firstOrNull { audio.isTrackSelected(it) }?.let { audio.getTrackFormat(it).language }
        if (wantSubtitles(playing?.dub == true, playingAudio)) return
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .setPreferredTextLanguage(null)
            .setIgnoredTextSelectionFlags(C.SELECTION_FLAG_DEFAULT)
            .build()
    }

    /** Imagem ou som que este celular não decodifica: avisa em vez de tocar preto ou mudo. */
    private fun failIfUnplayable(tracks: Tracks): Boolean {
        val all = tracks.groups.flatMap { g -> (0 until g.length).map { TrackSupport(g.type, g.isTrackSupported(it)) } }
        val message = unplayable(all) ?: return false
        player.stop()
        showError(message)
        return true
    }

    private fun showError(message: String) {
        card(status, false)
        errorText.text = message
        card(errorCard, true)
        // sem 'started': a página troca de versão sozinha, como num torrent travado
        PlayerBus.events?.error(message)
    }

    /**
     * "Tentar de novo": o mesmo vídeo, de onde parou. O player guarda a posição depois do erro; preparar
     * de novo continua dali. Carrega como da primeira vez: o cartão sai no primeiro quadro.
     */
    private fun retry() {
        if (playing == null) return
        // guarda onde parou antes de 'started' voltar a falso (sem ele a posição não é mandada)
        sendProgress()
        // fora do Wi-Fi e sem resposta: a pergunta dos dados móveis vem antes, como ao abrir o vídeo
        if (!MobileData.gate(this).allowedNow()) {
            askMobileData()
            return
        }
        started = false
        playStartedAt = SystemClock.elapsedRealtime()
        statusTitle.text = "Carregando o vídeo…"
        card(status, true)
        card(errorCard, false)
        player.prepare()
        player.play()
    }

    /** Mostra ou tira um cartão do app (carregando, fim ou erro) e acerta os controles do Media3. */
    private fun card(v: View, show: Boolean) {
        v.visibility = if (show) View.VISIBLE else View.GONE
        updateControls()
    }

    /**
     * Com um cartão do app na tela, os controles do Media3 saem e um toque não os traz de volta (ver
     * controlsAllowed). O título no alto fica: é nele que aparece o aviso de troca de versão.
     */
    private fun updateControls() {
        val allowed = controlsAllowed(
            loading = status.visibility == View.VISIBLE,
            ended = endCard.visibility == View.VISIBLE,
            failed = errorCard.visibility == View.VISIBLE,
            leaving = leaving,
        )
        if (view.useController == allowed) return
        view.useController = allowed
        // o círculo do Media3 não gira junto com o do cartão "Carregando o vídeo…"
        view.setShowBuffering(if (allowed) PlayerView.SHOW_BUFFERING_WHEN_PLAYING else PlayerView.SHOW_BUFFERING_NEVER)
        // de volta ao vídeo, o título segue os controles de novo (escondidos até um toque)
        top.visibility = if (allowed && !view.isControllerFullyVisible) View.GONE else View.VISIBLE
    }

    // ---- pular abertura, recapitulação e créditos ----

    /** Cada faixa do arquivo traz os capítulos dele. */
    private fun chaptersOf(tracks: Tracks): List<ChapterMark> =
        tracks.groups.asSequence()
            .flatMap { g -> (0 until g.length).asSequence().map { g.getTrackFormat(it).metadata } }
            .filterNotNull()
            .map { m -> (0 until m.length()).mapNotNull { m.get(it) as? Chapter }.filter { !it.isHidden } }
            .firstOrNull { it.isNotEmpty() }
            .orEmpty()
            .map { ChapterMark(it.title?.value, it.startTimeMs / 1000.0) }

    private fun duration() = player.duration.takeIf { it != C.TIME_UNSET && it > 0 }?.let { it / 1000.0 }

    private fun currentPart(): FittedPart? {
        if (!started || leaving || player.playbackState == Player.STATE_ENDED || errorCard.visibility == View.VISIBLE) return null
        return partAt(fittedParts(), player.currentPosition / 1000.0)
    }

    /** O que a página mandou para este vídeo (e não para o que acabou de sair). */
    private fun skipData() = PlayerBus.skip?.takeIf { it.title == session?.title }

    private fun fittedParts(): List<FittedPart> {
        val duration = duration()
        return fitParts(chapterParts(chapters, duration), skipData()?.parts.orEmpty(), duration)
    }

    /** Créditos que vão até o fim: em vez de pular, o próximo episódio é oferecido mais cedo. */
    private fun creditsEnd(part: FittedPart?) = part?.kind == SkipKind.CREDITS && part.reachesEnd(duration() ?: 0.0)

    private fun updateSkip() {
        val part = currentPart()
        if (part != null && part.exact && part.kind != SkipKind.CREDITS && skipData()?.auto == true && autoSkipped.add(part)) {
            seekTo(part.end)
            undo = part
            undoUntil = SystemClock.elapsedRealtime() + UNDO_MS
        }
        val back = undo?.takeIf { SystemClock.elapsedRealtime() < undoUntil }
        val target = back ?: part?.takeIf { !creditsEnd(it) && !nextOffered(it) }
        skipButton.visibility = if (target == null) View.GONE else View.VISIBLE
        if (target == null) return
        skipButton.text = if (back != null) target.kind.undo else target.kind.label
        skipButton.setOnClickListener {
            undo = null
            seekTo(if (back != null) target.start else target.end)
            skipButton.visibility = View.GONE
        }
    }

    private fun seekTo(seconds: Double) = player.seekTo((seconds * 1000).toLong())

    // ---- próximo episódio ----

    private fun visible() = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

    /** A tela só fica acesa carregando ou tocando: pausado, no fim ou com erro, ela apaga como sempre. */
    private fun updateScreen() {
        val loading = status.visibility == View.VISIBLE
        val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        if (keepScreenOn(loading, player.playWhenReady, player.playbackState, countdown != null)) window.addFlags(flag)
        else window.clearFlags(flag)
    }

    /** O torrent parou de chegar com o vídeo já tocando (ver stalled). */
    private fun stalledNow(): Boolean {
        val since = bufferingSince
        return stalled(
            torrent = playing?.url?.let { helperFile(it) } != null,
            started = started,
            playWhenReady = player.playWhenReady,
            state = player.playbackState,
            bufferingMs = if (since == 0L) 0L else SystemClock.elapsedRealtime() - since,
        )
    }

    /**
     * Enquanto carrega um vídeo do torrent, ou quando ele para de chegar no meio: pessoas conectadas e
     * velocidade, a cada segundo. A consulta espera a rede do torrent, então roda fora da linha principal.
     */
    private fun updateLoadingDetail() {
        val stalled = stalledNow()
        if (!stalled) stall.visibility = View.GONE
        val hash = whileLoading((status.visibility == View.VISIBLE || stalled) && visible()) { playing?.url?.let { helperFile(it)?.first } }
        if (hash == null) {
            statusDetail.visibility = View.GONE
            return
        }
        if (asked) return
        asked = true
        background.execute {
            val info = HelperRuntime.info(hash)
            handler.post {
                asked = false
                showLoadingDetail(hash, info)
            }
        }
    }

    private fun showLoadingDetail(hash: String, info: TorrentStatusInfo?) {
        // a resposta pode chegar depois de o vídeo começar ou de trocar de versão
        val current = playing?.url?.let { helperFile(it)?.first }
        val fresh = info?.takeIf { hash == current }
        if (fresh != null && status.visibility == View.VISIBLE) {
            statusDetail.text = loadingLine(fresh.ready, fresh.numPeers, fresh.downloadSpeed, SystemClock.elapsedRealtime() - playStartedAt)
            statusDetail.visibility = View.VISIBLE
        } else statusDetail.visibility = View.GONE
        // tocando, a linha vai embaixo do círculo do Media3 e não pega toque: os controles seguem valendo
        if (fresh != null && stalledNow()) {
            stall.text = stallText(fresh.ready, fresh.numPeers, fresh.downloadSpeed, SystemClock.elapsedRealtime() - bufferingSince)
            stall.visibility = View.VISIBLE
        } else stall.visibility = View.GONE
    }

    private fun hasNext() = !session?.next.isNullOrEmpty()

    private fun goNext() {
        if (!hasNext()) return
        countdown = null
        card(endCard, false)
        upNext.visibility = View.GONE
        // nos créditos ou quase no fim, conta como visto; antes disso, a posição fica guardada
        val opts = playing
        val duration = duration()
        if (started && opts != null && duration != null && nearlyOver(fittedParts(), player.currentPosition / 1000.0, duration)) {
            PlayerBus.events?.progress(resumeKey(opts), duration, duration)
            passed = true
        } else sendProgress()
        // o episódio que sai para já: ele seguia tocando, com imagem e som, por baixo de "Procurando a
        // melhor versão…". Primeiro os controles (senão a pausa os faria aparecer), depois a pausa.
        leaving = true
        updateControls()
        player.pause()
        PlayerBus.events?.next()
    }

    private fun nextOffered(part: FittedPart?): Boolean {
        val duration = duration() ?: return false
        val remaining = duration - player.currentPosition / 1000.0
        return hasNext() && started && !leaving && !dismissed && player.playbackState != Player.STATE_ENDED &&
            (remaining <= UP_NEXT_SECS || creditsEnd(part))
    }

    private fun updateUpNext() {
        val show = nextOffered(currentPart())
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
        card(endCard, true)
    }

    // ---- posição ----

    private fun sendProgress() {
        val opts = playing ?: return
        if (!started) return
        val time = player.currentPosition / 1000.0
        PlayerBus.savePosition(time)
        if (!passed) PlayerBus.events?.progress(resumeKey(opts), time, duration())
    }

    private fun resumeKey(opts: PlayOptions) = opts.resumeKey ?: session?.resumeKey ?: opts.title

    // ---- ciclo de vida ----

    override fun onStart() {
        super.onStart()
        HelperRuntime.playerForeground()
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
        // longe do player por 10 min, o torrent pausa (não gasta dados nem bateria à toa)
        HelperRuntime.playerBackground()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        background.shutdown()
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
        private const val TRACKS_IDLE_MS = 8_000L
        private const val TRACKS_WIDTH = 0.6f
        private const val UNDO_MS = 5_000L
        private const val AUTO_NEXT_SECS = 10
        private const val KEY_NOTIFICATIONS_ASKED = "notifications_asked"
    }
}

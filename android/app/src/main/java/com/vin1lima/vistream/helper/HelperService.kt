package com.vin1lima.vistream.helper

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.vin1lima.vistream.R
import com.vin1lima.vistream.player.MobileData
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicInteger

/**
 * Serviço em primeiro plano enquanto há torrent: o Android não mata o download com a tela apagada
 * ou o app em segundo plano. Some sozinho quando o torrent é removido.
 */
class HelperService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "Downloads de vídeo", NotificationManager.IMPORTANCE_LOW),
            )
        }
        // abre o app como o ícone faz: traz a tarefa como está (com o player por cima, se aberto)
        val launch = packageManager.getLaunchIntentForPackage(packageName)
            ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        val open = PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE)
        val notification: Notification = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_vistream)
            .setContentTitle("ViStream baixando…")
            .setContentText("O vídeo continua baixando enquanto você assiste.")
            .setContentIntent(open)
            .setOngoing(true)
            .build()
        try {
            ServiceCompat.startForeground(
                this, 1, notification,
                if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0,
            )
        } catch (_: Exception) {
            // o Android não deixou (ex.: acabou o tempo diário de serviço de download): segue sem
            // notificação; o download continua enquanto o app estiver aberto
            stopSelf()
            return START_NOT_STICKY
        }
        running = true
        // o torrent saiu antes de o serviço ligar: desliga agora (parar antes daria erro no Android)
        if (!wanted) stopSelf()
        return START_NOT_STICKY
    }

    /** Android 15+: serviço de download tem limite de horas por dia; ao acabar, sai na hora. */
    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }

    /** O app foi tirado da lista de recentes: encerra o torrent e apaga a pasta. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        HelperRuntime.shutdownLater(this, force = true) { stopSelf() }
    }

    companion object {
        private const val CHANNEL = "downloads"

        /** há torrent baixando (o serviço deve ficar ligado) */
        @Volatile private var wanted = false
        /** o serviço já está em primeiro plano (só então pode ser parado de fora) */
        @Volatile private var running = false

        fun start(context: Context) {
            wanted = true
            try {
                ContextCompat.startForegroundService(context, Intent(context, HelperService::class.java))
            } catch (_: Exception) {
                // app em segundo plano sem permissão para ligar o serviço: segue sem ele
            }
        }

        /** A notificação posta antes da permissão fica escondida: com a permissão, posta de novo. */
        fun refresh(context: Context) {
            if (wanted && running) start(context)
        }

        fun stop(context: Context) {
            wanted = false
            if (running) context.stopService(Intent(context, HelperService::class.java))
        }
    }
}

/** O ajudante do processo: um servidor, um motor de torrent, ligados na primeira vez que a página pede. */
object HelperRuntime {
    /** player no fundo por mais que isto: o torrent pausa (não gasta dados nem bateria à toa) */
    private const val BACKGROUND_PAUSE_MS = 10 * 60_000L

    /** só a página do app recebe esta chave (ver HelperServer) */
    private val key = ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    private var server: HelperServer? = null
    private var engine: Engine? = null
    @Volatile private var active: ActiveEngine? = null

    private object MainScheduler : Scheduler {
        private val main = Handler(Looper.getMainLooper())
        override fun post(delayMs: Long, task: Runnable) {
            main.postDelayed(task, delayMs)
        }
        override fun cancel(task: Runnable) = main.removeCallbacks(task)
    }

    /** O player foi para o fundo: em 10 min o torrent pausa, se ele não voltar. */
    fun playerBackground() = active?.playerBackground()

    fun playerForeground() = active?.playerForeground()

    @Synchronized
    fun url(context: Context): String {
        val app = context.applicationContext
        val running = server ?: run {
            val torrents = ActiveEngine(
                LibtorrentEngine(File(app.cacheDir, "torrents"), StateStore(File(app.filesDir, "torrent-state.bin"))),
                onActive = { active -> if (active) HelperService.start(app) else HelperService.stop(app) },
                scheduler = MainScheduler,
                backgroundPauseMs = BACKGROUND_PAUSE_MS,
            )
            val version = app.packageManager.getPackageInfo(app.packageName, 0).versionName ?: ""
            // fora do Wi-Fi, o torrent só entra depois de a pessoa dizer "Assistir" (até 10 min esperando)
            val gate = MobileData.gate(app)
            HelperServer(
                torrents, ::download, version,
                allowDownload = { gate.await(10 * 60_000L) },
                key = key,
                extensions = { Extensions.streams(app, it) },
                sources = { action, pkg -> Extensions.sources(app, action, pkg) },
            ).also {
                it.start()
                engine = torrents
                active = torrents
                server = it
            }
        }
        return "http://127.0.0.1:${running.listeningPort}/$key"
    }

    /** Como está um torrent (pessoas, velocidade) — para o cartão de carregamento do player. */
    fun info(hash: String): TorrentStatusInfo? = runCatching { engine?.info(hash) }.getOrNull()

    /** Nome de um arquivo do torrent (para o player dar nome às legendas). */
    fun fileName(hash: String, index: Int): String? =
        runCatching { engine?.fileName(hash, index) }.getOrNull()

    /** telas do app abertas: com o app reaberto logo em seguida, a tela antiga não desliga o ajudante da nova */
    private val screens = AtomicInteger()

    fun screenOpened() {
        screens.incrementAndGet()
    }

    fun screenClosed(context: Context, finishing: Boolean) {
        if (screens.decrementAndGet() == 0 && finishing) shutdownLater(context)
    }

    /** Desligar espera a rede do torrent e apaga arquivos: fora da linha principal, para o app fechar na hora. */
    fun shutdownLater(context: Context, force: Boolean = false, then: () -> Unit = {}) {
        val app = context.applicationContext
        Thread {
            runCatching { shutdown(app, force) }
            then()
        }.start()
    }

    /**
     * Fecha o servidor, remove o torrent e apaga a pasta (ao fechar o app). [force]: o app saiu da lista
     * de recentes, mesmo que o Android não tenha avisado a tela.
     */
    @Synchronized
    private fun shutdown(context: Context, force: Boolean) {
        if (!force && screens.get() > 0) return
        server?.stop()
        engine?.destroy()
        server = null
        engine = null
        active = null
        HelperService.stop(context.applicationContext)
    }

    /** Baixa um endereço http(s) com limite de bytes, seguindo até 5 redirecionamentos. */
    fun download(url: String, maxBytes: Int, headers: Map<String, String> = emptyMap()): ByteArray {
        var next = URL(url)
        repeat(6) {
            val c = next.openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            c.connectTimeout = 15_000
            c.readTimeout = 15_000
            c.setRequestProperty("User-Agent", "ViStream")
            headers.forEach { (name, value) -> c.setRequestProperty(name, value) }
            try {
                val code = c.responseCode
                if (code in 300..399) {
                    val location = c.getHeaderField("Location") ?: throw HelperException(502, "Redirecionamento sem destino.")
                    next = URL(next, location)
                    if (next.protocol != "http" && next.protocol != "https") throw HelperException(400, "Endereço inválido: use http ou https.")
                    return@repeat
                }
                if (code !in 200..299) throw HelperException(502, "O endereço respondeu $code.")
                val out = ByteArrayOutputStream()
                c.inputStream.use { input ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        if (out.size() > maxBytes) throw HelperException(413, "Arquivo grande demais.")
                    }
                }
                return out.toByteArray()
            } catch (e: IOException) {
                throw HelperException(502, "Não consegui baixar o endereço.")
            } finally {
                c.disconnect()
            }
        }
        throw HelperException(502, "Redirecionamentos demais.")
    }
}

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
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("ViStream baixando…")
            .setContentText("O vídeo continua baixando enquanto você assiste.")
            .setContentIntent(open)
            .setOngoing(true)
            .build()
        ServiceCompat.startForeground(
            this, 1, notification,
            if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0,
        )
        return START_NOT_STICKY
    }

    /** O app foi tirado da lista de recentes: encerra o torrent e apaga a pasta. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        HelperRuntime.shutdown(this)
        stopSelf()
    }

    companion object {
        private const val CHANNEL = "downloads"

        fun start(context: Context) =
            ContextCompat.startForegroundService(context, Intent(context, HelperService::class.java))

        fun stop(context: Context) = context.stopService(Intent(context, HelperService::class.java))
    }
}

/** O ajudante do processo: um servidor, um motor de torrent, ligados na primeira vez que a página pede. */
object HelperRuntime {
    private var server: HelperServer? = null
    private var engine: Engine? = null

    @Synchronized
    fun url(context: Context): String {
        val app = context.applicationContext
        val running = server ?: run {
            val torrents = ActiveEngine(LibtorrentEngine(File(app.cacheDir, "torrents"))) { active ->
                if (active) HelperService.start(app) else HelperService.stop(app)
            }
            val version = app.packageManager.getPackageInfo(app.packageName, 0).versionName ?: ""
            // fora do Wi-Fi, o torrent só entra depois de a pessoa dizer "Assistir" (até 10 min esperando)
            val gate = MobileData.gate(app)
            HelperServer(torrents, ::download, version, allowDownload = { gate.await(10 * 60_000L) }).also {
                it.start()
                engine = torrents
                server = it
            }
        }
        return "http://127.0.0.1:${running.listeningPort}"
    }

    /** Nome de um arquivo do torrent (para o player dar nome às legendas). */
    fun fileName(hash: String, index: Int): String? =
        runCatching { engine?.info(hash)?.files?.firstOrNull { it.index == index }?.name }.getOrNull()

    /** Fecha o servidor, remove o torrent e apaga a pasta (ao fechar o app). */
    @Synchronized
    fun shutdown(context: Context) {
        server?.stop()
        engine?.destroy()
        server = null
        engine = null
        HelperService.stop(context.applicationContext)
    }

    /** Baixa um endereço http(s) com limite de bytes, seguindo até 5 redirecionamentos. */
    fun download(url: String, maxBytes: Int): ByteArray {
        var next = URL(url)
        repeat(6) {
            val c = next.openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            c.connectTimeout = 15_000
            c.readTimeout = 15_000
            c.setRequestProperty("User-Agent", "ViStream")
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

/** Avisa quando passa a haver (ou deixa de haver) torrent, para ligar e desligar o serviço. */
private class ActiveEngine(private val inner: Engine, private val onActive: (Boolean) -> Unit) : Engine by inner {
    private var current: String? = null

    override fun add(input: TorrentInput): String = inner.add(input).also {
        if (current == null) onActive(true)
        current = it
    }

    override fun remove(hash: String) {
        inner.remove(hash)
        if (hash == current) {
            current = null
            onActive(false)
        }
    }
}

package com.vin1lima.vistream.update

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

private const val LATEST = "https://api.github.com/repos/Vin1Lima/aniradar/releases/latest"

/**
 * Atualização pelo próprio app (como o electron-updater no PC): procura a release mais nova no
 * GitHub, baixa o ViStream-<versão>.apk e abre o instalador do Android. [emit] manda cada estado
 * para a página no formato UpdateState (src/lib/updateState.ts).
 */
class Updater(private val context: Context, private val emit: (JSObject) -> Unit) {
    private val current = context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "0.0.0"

    /**
     * Só no app de teste (debug): files/updates-url.txt troca o endereço da release, para testar a
     * atualização com uma release de mentira. O app de release sempre usa o GitHub.
     */
    private val latestUrl: String = run {
        val debuggable = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val override = File(context.filesDir, "updates-url.txt").takeIf { debuggable && it.isFile }
        override?.readText()?.trim()?.takeIf { it.startsWith("http") } ?: LATEST
    }
    private val work = Executors.newSingleThreadExecutor().apply {
        // um .apk que ficou de antes já foi instalado (o app abriu de novo) ou foi deixado de lado
        execute { File(context.cacheDir, "updates").deleteRecursively() }
    }

    private var status = "idle"
    private var version: String? = null
    private var percent: Int? = null
    private var checkedAt: Long? = null
    private var error: String? = null
    private var url: String? = null
    private var file: File? = null
    private var waitingPermission = false

    @Synchronized
    fun state(): JSObject = JSObject().apply {
        put("status", status)
        put("current", current)
        version?.let { put("version", it) }
        percent?.let { put("percent", it) }
        checkedAt?.let { put("checkedAt", it) }
        error?.let { put("error", it) }
    }

    @Synchronized
    private fun set(change: Updater.() -> Unit) {
        change()
        emit(state())
    }

    fun check(): JSObject {
        synchronized(this) {
            if (status == "checking" || status == "downloading" || status == "ready") return state()
        }
        set { status = "checking"; error = null }
        work.execute {
            try {
                val release = JSONObject(get(URL(latestUrl)))
                val latest = release.getString("tag_name").removePrefix("v")
                val list = release.getJSONArray("assets")
                val assets = (0 until list.length()).map {
                    val a = list.getJSONObject(it)
                    a.getString("name") to a.getString("browser_download_url")
                }
                val apk = if (latestUrl == LATEST) apkUrl(assets, latest) else apkUrl(assets, latest, from = "")
                set {
                    checkedAt = System.currentTimeMillis()
                    if (apk != null && isNewer(latest, current)) {
                        status = "available"
                        version = latest
                        url = apk
                    } else {
                        status = "latest"
                    }
                }
            } catch (e: Exception) {
                set { status = "error"; error = e.message ?: "Sem conexão." }
            }
        }
        return state()
    }

    fun download(): Boolean {
        val target = synchronized(this) {
            val retry = status == "error" && percent != null
            if ((status != "available" && !retry) || url == null) return false
            url!!
        }
        set { status = "downloading"; percent = 0; error = null }
        work.execute {
            try {
                val dir = File(context.cacheDir, "updates").apply { deleteRecursively(); mkdirs() }
                val out = File(dir, "ViStream-$version.apk")
                val c = URL(target).openConnection() as HttpURLConnection
                c.connectTimeout = 15_000
                c.readTimeout = 30_000
                c.setRequestProperty("User-Agent", "ViStream")
                val total = c.contentLengthLong
                var done = 0L
                c.inputStream.use { input ->
                    out.outputStream().use { output ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            output.write(buf, 0, n)
                            done += n
                            if (total > 0) {
                                val p = (done * 100 / total).toInt()
                                if (p != percent) set { percent = p }
                            }
                        }
                    }
                }
                c.disconnect()
                if (total > 0 && done != total) throw IllegalStateException("O download parou no meio.")
                file = out
                set { status = "ready"; percent = 100 }
                install()
            } catch (e: Exception) {
                set { status = "error"; error = e.message ?: "O download parou." }
            }
        }
        return true
    }

    /** Abre o instalador do Android; se faltar a permissão de instalar apps, leva até ela primeiro. */
    fun install(): Boolean {
        val apk = file ?: return false
        if (Build.VERSION.SDK_INT >= 26 && !context.packageManager.canRequestPackageInstalls()) {
            waitingPermission = true
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            return true
        }
        waitingPermission = false
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
        context.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        return true
    }

    /** Voltou da tela de permissão: se liberou, segue para o instalador. */
    fun resume() {
        if (!waitingPermission) return
        if (Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()) install()
    }

    private fun get(url: URL): String {
        val c = url.openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 15_000
        c.setRequestProperty("Accept", "application/vnd.github+json")
        c.setRequestProperty("User-Agent", "ViStream")
        try {
            if (c.responseCode != 200) throw IllegalStateException("O GitHub respondeu ${c.responseCode}.")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }
}

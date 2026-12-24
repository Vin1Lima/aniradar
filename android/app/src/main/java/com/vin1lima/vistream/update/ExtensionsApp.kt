package com.vin1lima.vistream.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.pm.PackageInfoCompat
import com.getcapacitor.JSObject
import com.vin1lima.vistream.BuildConfig
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

/** O ajudante só abre as extensões do Android 8.1 em diante (ver o Carregador dele). */
private const val MIN_SDK = 27

/** Como está o app "ViStream Extensões": [installed] é a versão no celular, [wanted] a que este ViStream espera. */
fun extensionsStatus(sdk: Int, installed: Long?, wanted: Long): String = when {
    sdk < MIN_SDK -> "unsupported"
    installed == null -> "missing"
    installed < wanted -> "outdated"
    else -> "ready"
}

/** Sai na mesma release do ViStream: os dois foram testados juntos. */
fun extensionsUrl(version: String): String = "${RELEASES}v$version/ViStream-Extensoes-$version.apk"

/**
 * Instala e atualiza o app ajudante que roda as extensões (pasta ajudante/), a pedido da pessoa na tela
 * das fontes. [emit] manda cada estado para a página (ExtensionsAppState em src/lib/extensions.ts).
 */
class ExtensionsApp(private val context: Context, private val emit: (JSObject) -> Unit) {
    private val dir = File(context.cacheDir, "ajudante")
    private val work = Executors.newSingleThreadExecutor()
    private var busy: String? = null
    private var percent = 0
    private var error: String? = null
    private var file: File? = null
    private var waitingPermission = false

    private val installed = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.data?.schemeSpecificPart == PACKAGE) settle()
        }
    }

    init {
        val changes = IntentFilter(Intent.ACTION_PACKAGE_ADDED).apply {
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addDataScheme("package")
        }
        ContextCompat.registerReceiver(context, installed, changes, ContextCompat.RECEIVER_NOT_EXPORTED)
        work.execute { dir.deleteRecursively() }
    }

    @Synchronized
    fun state(): JSObject = JSObject().apply {
        put("status", busy ?: found())
        if (busy == "downloading") put("percent", percent)
        error?.let { put("error", it) }
    }

    @Synchronized
    private fun set(change: ExtensionsApp.() -> Unit) {
        change()
        emit(state())
    }

    private fun found(): String {
        val info = runCatching { context.packageManager.getPackageInfo(PACKAGE, 0) }.getOrNull()
        return extensionsStatus(Build.VERSION.SDK_INT, info?.let(PackageInfoCompat::getLongVersionCode), BuildConfig.EXTENSIONS_VERSION)
    }

    /** Baixa (se ainda não baixou) e abre o instalador do Android. */
    fun install(): Boolean {
        val ready = synchronized(this) {
            if (busy == "downloading") return false
            file?.takeIf { it.isFile }.also { if (it == null) busy = "downloading" }
        }
        if (ready != null) {
            open(ready)
            return true
        }
        set { percent = 0; error = null }
        work.execute {
            try {
                dir.deleteRecursively()
                dir.mkdirs()
                val apk = File(dir, "ViStream-Extensoes.apk")
                downloadApk(url(), apk) { p -> set { percent = p } }
                check(apk)
                synchronized(this) { file = apk }
                open(apk)
            } catch (e: Exception) {
                Log.w("ExtensionsApp", "não baixou", e)
                set { busy = null; error = if (e is IOException) "O download parou. Confira a internet e tente de novo." else e.message }
            }
        }
        return true
    }

    private fun open(apk: File) {
        try {
            val opened = openInstaller(context, apk)
            set { busy = "installing"; error = null; waitingPermission = !opened }
        } catch (e: Exception) {
            set { busy = null; error = "O Android não abriu o instalador." }
        }
    }

    /** Voltou ao ViStream: da tela de permissão (segue para o instalador, se liberou) ou do instalador. */
    fun resume() {
        val apk = file
        val waited = synchronized(this) { waitingPermission.also { waitingPermission = false } }
        if (!waited) {
            if (busy == "installing") settle()
        } else if (apk != null && context.packageManager.canRequestPackageInstalls()) {
            open(apk)
        } else {
            set { busy = null; error = "Para instalar, o Android precisa que você permita ao ViStream instalar aplicativos." }
        }
    }

    /** O instalador terminou ou foi cancelado: vale o que está no celular. */
    private fun settle() = set {
        if (busy == "installing") busy = null
        if (busy == null && found() == "ready") {
            error = null
            file = null
            work.execute { dir.deleteRecursively() }
        }
    }

    fun close() {
        context.unregisterReceiver(installed)
        work.shutdown()
    }

    /** O ViStream não conversa com um ajudante assinado por outra chave: nem oferecer para instalar. */
    @Suppress("DEPRECATION")
    private fun check(apk: File) {
        fun signers(info: PackageInfo?) = info?.signatures.orEmpty().map { it.toCharsString() }.toSet()
        val pm = context.packageManager
        val got = pm.getPackageArchiveInfo(apk.path, PackageManager.GET_SIGNATURES)
            ?: throw IllegalStateException("O arquivo veio estragado. Tente de novo.")
        val mine = signers(pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES))
        if (got.packageName != PACKAGE || mine.isEmpty() || signers(got) != mine) {
            throw IllegalStateException("O arquivo baixado não é o do ViStream.")
        }
    }

    /** Só no app de teste (debug): files/ajudante-url.txt troca o endereço. O de release sempre usa o GitHub. */
    private fun url(): String {
        val debuggable = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val override = File(context.filesDir, "ajudante-url.txt").takeIf { debuggable && it.isFile }
        return override?.readText()?.trim()?.takeIf { it.startsWith("http") } ?: extensionsUrl(BuildConfig.VERSION_NAME)
    }

    private companion object {
        const val PACKAGE = "com.vin1lima.vistream.ajudante"
    }
}

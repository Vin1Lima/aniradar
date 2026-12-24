package com.vin1lima.vistream.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Baixa um .apk da release, avisando a porcentagem quando ela muda. */
fun downloadApk(url: String, out: File, onPercent: (Int) -> Unit) {
    val c = URL(url).openConnection() as HttpURLConnection
    c.connectTimeout = 15_000
    c.readTimeout = 30_000
    c.setRequestProperty("User-Agent", "ViStream")
    try {
        if (c.responseCode != 200) throw IllegalStateException("O GitHub respondeu ${c.responseCode}.")
        val total = c.contentLengthLong
        var done = 0L
        var last = 0
        c.inputStream.use { input ->
            out.outputStream().use { output ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    output.write(buf, 0, n)
                    done += n
                    val p = if (total > 0) (done * 100 / total).toInt() else 0
                    if (p != last) onPercent(p)
                    last = p
                }
            }
        }
        if (total > 0 && done != total) throw IllegalStateException("O download parou no meio.")
    } finally {
        c.disconnect()
    }
}

/** Abre o instalador do Android com o [apk]. false: falta a permissão de instalar apps, e abriu a tela dela. */
fun openInstaller(context: Context, apk: File): Boolean {
    if (!context.packageManager.canRequestPackageInstalls()) {
        context.startActivity(
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        return false
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
    context.startActivity(
        Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
    )
    return true
}

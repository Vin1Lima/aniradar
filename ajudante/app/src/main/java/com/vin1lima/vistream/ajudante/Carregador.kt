package com.vin1lima.vistream.ajudante

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import dalvik.system.PathClassLoader
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.AnimeSourceFactory
import java.security.MessageDigest

/**
 * Acha e abre as extensões instaladas, com as regras do Aniyomi: a marca no manifesto, a versão do
 * contrato e a assinatura de quem fez. A assinatura diz quem fez, não que o programa é seguro: por isso
 * elas rodam aqui, num app sem conta e sem dados, e não no ViStream.
 */
class Carregador(private val context: Context) {
    private val trusted: String =
        context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
            .metaData.getString("assinaturaConfiavel").orEmpty().removePrefix("sha256:")

    @Suppress("DEPRECATION")
    fun sources(): List<AnimeSource> {
        val signing = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val flags = PackageManager.GET_CONFIGURATIONS or PackageManager.GET_META_DATA or signing
        return context.packageManager.getInstalledPackages(flags)
            .filter { p -> p.reqFeatures.orEmpty().any { it.name == FEATURE } }
            .flatMap(::load)
    }

    private fun load(pkg: PackageInfo): List<AnimeSource> {
        val app = pkg.applicationInfo ?: return emptyList()
        val lib = pkg.versionName?.substringBeforeLast('.')?.toDoubleOrNull()
        if (lib !in LIBS) return refuse(pkg, "versão do contrato $lib")
        if (trusted.isEmpty() || trusted !in signatures(pkg)) return refuse(pkg, "assinatura desconhecida")
        val names = app.metaData?.getString(CLASS) ?: return refuse(pkg, "não diz qual classe abrir")
        return try {
            val loader = PathClassLoader(app.sourceDir, null, context.classLoader)
            names.split(";").map { it.trim() }.flatMap { n ->
                val name = if (n.startsWith(".")) pkg.packageName + n else n
                when (val made = Class.forName(name, false, loader).getDeclaredConstructor().newInstance()) {
                    is AnimeSource -> listOf(made)
                    is AnimeSourceFactory -> made.createSources()
                    else -> emptyList()
                }
            }.also { Log.i(TAG, "${pkg.packageName}: aberta, fontes ${it.map(AnimeSource::name)}") }
        } catch (e: Throwable) {
            // código de terceiros: uma extensão quebrada não derruba as outras
            refuse(pkg, "não abriu: $e")
        }
    }

    private fun refuse(pkg: PackageInfo, why: String): List<AnimeSource> {
        Log.w(TAG, "${pkg.packageName}: recusada, $why")
        return emptyList()
    }

    @Suppress("DEPRECATION")
    private fun signatures(pkg: PackageInfo): List<String> {
        val certs = if (Build.VERSION.SDK_INT >= 28) {
            pkg.signingInfo?.let { if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory }
        } else {
            pkg.signatures
        }
        return certs.orEmpty().map { c ->
            MessageDigest.getInstance("SHA-256").digest(c.toByteArray()).joinToString("") { "%02x".format(it) }
        }
    }

    private companion object {
        const val TAG = "AJUDANTE"
        const val FEATURE = "tachiyomi.animeextension"
        const val CLASS = "tachiyomi.animeextension.class"
        val LIBS = listOf(14.0, 16.0, 17.0)
    }
}

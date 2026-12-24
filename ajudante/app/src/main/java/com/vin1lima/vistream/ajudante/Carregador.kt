package com.vin1lima.vistream.ajudante

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import dalvik.system.DelegateLastClassLoader
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.AnimeSourceFactory
import java.io.File
import java.io.IOException
import java.security.MessageDigest

/**
 * Guarda e abre as extensões, com as regras do Aniyomi: a marca no manifesto, a versão do contrato e
 * a assinatura do repositório. A assinatura diz quem fez, não que o programa é seguro: por isso elas
 * rodam aqui, num app sem conta e sem dados, e não no ViStream.
 */
class Carregador(private val context: Context, private val assinatura: String) {
    class Instalada(
        val pkg: String,
        val codigo: Long,
        val versao: String,
        val nome: String,
        val adulta: Boolean,
        val fontes: List<AnimeSource>,
        val erro: String?,
    )

    private val pasta = File(context.filesDir, "exts").apply { mkdirs() }

    /** as fontes ficam abertas: algumas têm um servidor próprio, que precisa continuar vivo enquanto o vídeo toca */
    private val abertas = HashMap<String, Instalada>()

    @Synchronized
    fun instaladas(): List<Instalada> = pasta.listFiles().orEmpty().filter { it.extension == "ext" }.map { f ->
        abertas.getOrPut(f.nameWithoutExtension) { abrir(f) }
    }

    /** Confere o arquivo baixado e só então o guarda; quem não passa é apagado sem ser aberto. */
    @Synchronized
    fun instalar(baixado: File, pkg: String) {
        try {
            val info = ler(baixado) ?: throw IOException("o arquivo não é uma extensão")
            if (info.packageName != pkg) throw IOException("o arquivo é de outra extensão")
            conferir(info)
            baixado.setReadOnly() // o Android 14+ só abre código de arquivo que ninguém pode mudar
            val destino = arquivo(pkg)
            if (!baixado.renameTo(destino)) throw IOException("sem espaço para guardar a extensão")
            abertas.remove(pkg)
        } finally {
            baixado.delete()
        }
    }

    @Synchronized
    fun remover(pkg: String) {
        arquivo(pkg).delete()
        abertas.remove(pkg)
    }

    private fun arquivo(pkg: String): File {
        require('/' !in pkg && ".." !in pkg)
        return File(pasta, "$pkg.ext")
    }

    private fun conferir(info: PackageInfo) {
        if (info.reqFeatures.orEmpty().none { it.name == "tachiyomi.animeextension" }) throw IOException("o arquivo não é uma extensão")
        val certs = assinaturas(info)
        if (assinatura.isEmpty() || assinatura !in certs) throw IOException("a assinatura não é a do repositório")
        val meta = info.applicationInfo?.metaData
        val lib = meta?.getInt("aniyomix.extensionLib")?.takeIf { it != 0 }?.toDouble()
            ?: info.versionName?.substringBeforeLast('.')?.toDoubleOrNull()
        if (lib !in LIBS) throw IOException("feita para outra versão do Aniyomi ($lib)")
    }

    private fun abrir(f: File): Instalada {
        val pkg = f.nameWithoutExtension
        var codigo = 0L
        var versao = ""
        var adulta = false
        return try {
            val info = ler(f) ?: throw IOException("arquivo estragado")
            codigo = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
            versao = info.versionName.orEmpty()
            adulta = info.applicationInfo?.metaData?.getInt("tachiyomi.animeextension.nsfw") == 1
            conferir(info) // de novo: o arquivo ficou guardado desde a última vez
            val classes = info.applicationInfo?.metaData?.getString("tachiyomi.animeextension.class")
                ?: throw IOException("não diz qual classe abrir")
            // a extensão usa primeiro as bibliotecas que ela mesma traz, depois as daqui
            val loader = DelegateLastClassLoader(f.absolutePath, context.classLoader)
            val todas = classes.split(";").map { it.trim() }.flatMap { n ->
                val nome = if (n.startsWith(".")) info.packageName + n else n
                when (val feita = Class.forName(nome, false, loader).getDeclaredConstructor().newInstance()) {
                    is AnimeSource -> listOf(feita)
                    is AnimeSourceFactory -> feita.createSources()
                    else -> emptyList()
                }
            }
            val fontes = todas.filter { it.lang == Repositorio.IDIOMA }
            Log.i(TAG, "$pkg: aberta, fontes ${fontes.map(AnimeSource::name)}")
            Instalada(pkg, codigo, versao, fontes.firstOrNull()?.name ?: pkg.substringAfterLast('.'), adulta, fontes, null)
        } catch (e: Throwable) {
            // código de terceiros: uma extensão quebrada não derruba as outras
            Log.w(TAG, "$pkg: não abriu", e)
            Instalada(pkg, codigo, versao, pkg.substringAfterLast('.'), adulta, emptyList(), e.message ?: e.javaClass.simpleName)
        }
    }

    @Suppress("DEPRECATION")
    private fun ler(f: File): PackageInfo? {
        val novas = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else 0
        val flags = PackageManager.GET_CONFIGURATIONS or PackageManager.GET_META_DATA or PackageManager.GET_SIGNATURES or novas
        return context.packageManager.getPackageArchiveInfo(f.absolutePath, flags)
    }

    @Suppress("DEPRECATION")
    private fun assinaturas(info: PackageInfo): List<String> {
        val signing = if (Build.VERSION.SDK_INT >= 28) info.signingInfo else null
        // o Android 9 e o 10 não preenchem signingInfo para um arquivo solto
        val certs = signing?.let { if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory }
            ?: info.signatures
        return certs.orEmpty().map { c ->
            MessageDigest.getInstance("SHA-256").digest(c.toByteArray()).joinToString("") { "%02x".format(it) }
        }
    }

    private companion object {
        const val TAG = "AJUDANTE"
        val LIBS = listOf(14.0, 16.0, 17.0)
    }
}

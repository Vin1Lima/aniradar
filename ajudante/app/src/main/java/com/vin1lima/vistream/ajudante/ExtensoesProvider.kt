package com.vin1lima.vistream.ajudante

import android.content.ContentProvider
import android.content.ContentValues
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.util.Log
import java.io.File
import java.io.IOException

/** A porta do ajudante. Só responde ao ViStream: a permissão é de assinatura. */
class ExtensoesProvider : ContentProvider() {
    private val meta by lazy {
        context!!.packageManager.getApplicationInfo(context!!.packageName, PackageManager.GET_META_DATA).metaData
    }
    private val repo by lazy { Repositorio(meta.getString("repositorio").orEmpty()) }
    private val carregador by lazy { Carregador(context!!, meta.getString("assinatura").orEmpty().removePrefix("sha256:")) }
    private val buscador by lazy { Buscador(carregador::instaladas) }

    override fun onCreate() = true

    override fun call(method: String, arg: String?, extras: Bundle?): Bundle? {
        // o Android não confere a permissão no call(): conferir aqui
        context!!.enforceCallingPermission("com.vin1lima.vistream.ajudante.PEDIR", "Só o ViStream pode pedir vídeos.")
        val out = Bundle()
        try {
            when (method) {
                "streams" -> out.putString("streams", buscador.streams(arg.orEmpty()).toString())
                "lista" -> lista(out)
                "instalar" -> instalar(arg.orEmpty())
                "remover" -> {
                    buscador.fechar(arg.orEmpty())
                    carregador.remover(arg.orEmpty())
                }
                else -> return null
            }
        } catch (e: Exception) {
            Log.w("AJUDANTE", "$method $arg", e)
            out.putString("erro", motivo(e))
        }
        return out
    }

    /** O que o repositório oferece em português e o que já está instalado; sem internet, só as instaladas. */
    private fun lista(out: Bundle) {
        val tem = carregador.instaladas()
        val ofertas = try {
            repo.ofertas()
        } catch (e: IOException) {
            if (tem.isEmpty()) throw e
            out.putString("aviso", motivo(e))
            emptyList()
        }
        out.putString("lista", juntar(ofertas, tem).toString())
    }

    /** As falhas da rede vêm em inglês e com endereços; as daqui já dizem o que houve. */
    private fun motivo(e: Exception): String = when {
        e is IOException && e.javaClass != IOException::class.java -> "sem resposta do repositório, confira a internet"
        else -> e.message ?: e.javaClass.simpleName
    }

    private fun instalar(pkg: String) {
        val oferta = repo.ofertas().firstOrNull { it.pkg == pkg } ?: throw IllegalArgumentException("essa extensão não está na lista")
        val baixado = File.createTempFile("ext", ".apk", context!!.cacheDir)
        try {
            repo.baixar(oferta, baixado)
            buscador.fechar(pkg)
            carregador.instalar(baixado, pkg)
        } finally {
            baixado.delete()
        }
        carregador.instaladas().firstOrNull { it.pkg == pkg }?.erro?.let { throw IllegalStateException("a extensão não abriu: $it") }
    }

    override fun query(u: Uri, p: Array<String>?, s: String?, a: Array<String>?, o: String?) = null
    override fun getType(uri: Uri) = null
    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun delete(uri: Uri, s: String?, a: Array<String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<String>?) = 0
}

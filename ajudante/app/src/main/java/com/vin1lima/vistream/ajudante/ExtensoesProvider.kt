package com.vin1lima.vistream.ajudante

import android.content.ContentProvider
import android.content.ContentValues
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** A porta do ajudante. Só responde ao ViStream: a permissão é de assinatura. */
class ExtensoesProvider : ContentProvider() {
    private val meta by lazy {
        context!!.packageManager.getApplicationInfo(context!!.packageName, PackageManager.GET_META_DATA).metaData
    }
    private val repo by lazy { Repositorio(meta.getString("repositorio").orEmpty()) }
    private val carregador by lazy { Carregador(context!!, meta.getString("assinatura").orEmpty().removePrefix("sha256:")) }
    private val buscador by lazy { Buscador(carregador::fontes) }

    override fun onCreate() = true

    override fun call(method: String, arg: String?, extras: Bundle?): Bundle? {
        // o Android não confere a permissão no call(): conferir aqui
        context!!.enforceCallingPermission("com.vin1lima.vistream.ajudante.PEDIR", "Só o ViStream pode pedir vídeos.")
        val out = Bundle()
        try {
            when (method) {
                "streams" -> out.putString("streams", buscador.streams(arg.orEmpty()).toString())
                "lista" -> out.putString("lista", lista().toString())
                "instalar" -> instalar(arg.orEmpty())
                "remover" -> carregador.remover(arg.orEmpty())
                else -> return null
            }
        } catch (e: Exception) {
            Log.w("AJUDANTE", "$method $arg", e)
            out.putString("erro", e.message ?: e.javaClass.simpleName)
        }
        return out
    }

    /** O que o repositório oferece em português e o que já está instalado. */
    private fun lista(): JSONArray {
        val tem = carregador.instaladas().associateBy { it.pkg }
        return JSONArray(
            repo.ofertas().map { o ->
                val i = tem[o.pkg]
                JSONObject().put("pkg", o.pkg).put("nome", o.nome).put("versao", o.versao).put("adulto", o.adulto)
                    .put("instalada", i != null).put("atualizar", i != null && i.codigo < o.codigo).put("erro", i?.erro)
            },
        )
    }

    private fun instalar(pkg: String) {
        val oferta = repo.ofertas().firstOrNull { it.pkg == pkg } ?: throw IllegalArgumentException("essa extensão não está na lista")
        val baixado = File.createTempFile("ext", ".apk", context!!.cacheDir)
        try {
            repo.baixar(oferta, baixado)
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

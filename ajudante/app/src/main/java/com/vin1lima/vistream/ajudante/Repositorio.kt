package com.vin1lima.vistream.ajudante

import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Uma extensão da lista do repositório. */
data class Oferta(val pkg: String, val nome: String, val apk: String, val codigo: Long, val versao: String, val adulto: Boolean)

/** Uma linha da tela para cada extensão: as do repositório e as instaladas que ele não oferece mais. */
fun juntar(ofertas: List<Oferta>, instaladas: List<Carregador.Instalada>): JSONArray {
    val tem = instaladas.associateBy { it.pkg }
    val oferecidas = ofertas.map { o ->
        val i = tem[o.pkg]
        JSONObject().put("pkg", o.pkg).put("nome", o.nome).put("versao", (i?.versao ?: o.versao)).put("adulto", o.adulto)
            .put("instalada", i != null).put("atualizar", i != null && i.codigo < o.codigo).put("erro", i?.erro)
    }
    val sobras = instaladas.filter { i -> ofertas.none { it.pkg == i.pkg } }.map { i ->
        JSONObject().put("pkg", i.pkg).put("nome", i.nome).put("versao", i.versao).put("adulto", i.adulta)
            .put("instalada", true).put("atualizar", false).put("erro", i.erro)
    }
    return JSONArray(oferecidas + sobras)
}

/** A lista de extensões do Yūzōnō, só com as fontes em português do Brasil. */
class Repositorio(private val base: String) {
    private val client = OkHttpClient.Builder().callTimeout(60, TimeUnit.SECONDS).build()

    fun ofertas(): List<Oferta> = client.newCall(Request.Builder().url("$base/index.min.json").build()).execute().use { res ->
        if (!res.isSuccessful) throw IOException("a lista de extensões respondeu ${res.code}")
        ler(res.body.string())
    }

    fun baixar(oferta: Oferta, destino: File) {
        client.newCall(Request.Builder().url("$base/apk/${oferta.apk}").build()).execute().use { res ->
            if (!res.isSuccessful) throw IOException("a extensão respondeu ${res.code}")
            destino.outputStream().use { out ->
                val buffer = ByteArray(16 * 1024)
                var total = 0L
                val input = res.body.byteStream()
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    total += n
                    if (total > MAX_APK) throw IOException("arquivo grande demais para uma extensão")
                    out.write(buffer, 0, n)
                }
            }
        }
    }

    companion object {
        const val IDIOMA = "pt-BR"
        private const val MAX_APK = 30L * 1024 * 1024
        // viram nome de arquivo e endereço: nada de barras nem ".."
        private val PKG = Regex("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+")
        private val APK = Regex("[A-Za-z0-9_-][A-Za-z0-9._-]*\\.apk")

        fun ler(json: String): List<Oferta> {
            val lista = JSONArray(json)
            return (0 until lista.length()).mapNotNull { lista.optJSONObject(it) }.mapNotNull { e ->
                val pkg = e.optString("pkg")
                val apk = e.optString("apk")
                if (e.optString("lang") != IDIOMA || !PKG.matches(pkg) || !APK.matches(apk)) return@mapNotNull null
                val nome = e.optString("name").removePrefix("Aniyomi: ").ifBlank { pkg.substringAfterLast('.') }
                Oferta(pkg, nome, apk, e.optLong("code"), e.optString("version"), e.optInt("nsfw") != 0)
            }.sortedBy { it.nome.lowercase() }
        }
    }
}

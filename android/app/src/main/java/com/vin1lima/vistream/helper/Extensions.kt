package com.vin1lima.vistream.helper

import android.content.ContentProviderClient
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.DeadObjectException
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

/**
 * O app ajudante "ViStream Extensões" (pasta ajudante/), que roda as extensões do Aniyomi separado
 * daqui, onde fica a conta. O ViStream só pergunta e recebe texto: nada do ajudante roda neste app.
 */
object Extensions {
    private const val PACKAGE = "com.vin1lima.vistream.ajudante"
    private const val AUTHORITY = "$PACKAGE.extensoes"

    /**
     * A ligação fica aberta: algumas extensões entregam o vídeo por um servidor delas, e o Android
     * congelaria o ajudante, sem tela, no meio do episódio. "Unstable": se uma extensão derrubar o
     * ajudante, o ViStream continua de pé.
     */
    private var client: ContentProviderClient? = null

    /** Os vídeos que as extensões acham para "series/kitsu:ID:EPISÓDIO"; "[]" sem o ajudante instalado. */
    fun streams(context: Context, path: String): String = ask(context, "streams", path)?.getString("streams") ?: "[]"

    /** "lista", "instalar" ou "remover": as fontes que o ajudante conhece; null sem ele instalado. */
    fun sources(context: Context, action: String, pkg: String): JSONObject? {
        val answer = ask(context, action, pkg) ?: return null
        answer.getString("erro")?.let { throw HelperException(502, it) }
        val out = JSONObject().put("instalado", true).put("aviso", answer.getString("aviso"))
        answer.getString("lista")?.let { out.put("fontes", JSONArray(it)) }
        return out
    }

    private fun ask(context: Context, method: String, arg: String): Bundle? {
        val open = connect(context) ?: return null
        return try {
            open.call(method, arg, null)
        } catch (_: DeadObjectException) {
            // o ajudante caiu ou foi atualizado: liga de novo, uma vez
            drop(open)
            connect(context)?.call(method, arg, null)
        }
    }

    @Synchronized
    private fun connect(context: Context): ContentProviderClient? {
        client?.let { return it }
        val pm = context.packageManager
        // outro app poderia usar o mesmo endereço: vale só o assinado com a mesma chave do ViStream
        if (pm.resolveContentProvider(AUTHORITY, 0)?.packageName != PACKAGE) return null
        if (pm.checkSignatures(context.packageName, PACKAGE) != PackageManager.SIGNATURE_MATCH) return null
        client = context.contentResolver.acquireUnstableContentProviderClient(AUTHORITY)
        return client
    }

    @Synchronized
    private fun drop(dead: ContentProviderClient) {
        if (client === dead) client = null
        dead.close()
    }
}

/** Vídeo de uma extensão: o endereço e o que o site exige para entregá-lo. */
class ExtensionVideo(val url: String, val headers: Map<String, String>)

/**
 * A página só conhece ".../ext/video/N/nome"; o player troca pelo endereço de verdade com os
 * cabeçalhos (ver Loading). Guarda os últimos, que são os das listas abertas há pouco.
 */
object ExtensionVideos {
    private const val MAX = 500
    private const val MAX_PER_ASK = 100
    private val PATH = Regex("/ext/video/(\\d+)/")
    private val HEADER_NAME = Regex("[A-Za-z0-9-]{1,64}")
    private val next = AtomicInteger()
    private val videos = object : LinkedHashMap<Int, ExtensionVideo>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Int, ExtensionVideo>) = size > MAX
    }

    @Synchronized
    fun find(url: String): ExtensionVideo? = PATH.find(url)?.let { videos[it.groupValues[1].toInt()] }

    /** Troca a resposta do ajudante pela de um add-on do Stremio, com endereços que o player entende. */
    @Synchronized
    fun toStreams(json: String, base: String): JSONObject {
        val list = JSONArray(json)
        val streams = JSONArray()
        for (i in 0 until minOf(list.length(), MAX_PER_ASK)) {
            val v = list.optJSONObject(i) ?: continue
            val url = v.optString("url")
            if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(url)) continue
            val given = v.optJSONObject("headers") ?: JSONObject()
            val headers = given.keys().asSequence().associateWith { given.optString(it) }
                .filter { (k, value) -> HEADER_NAME.matches(k) && value.none { it < ' ' } }
            val id = next.incrementAndGet()
            videos[id] = ExtensionVideo(url, headers)
            // o fim do nome (.m3u8, .mkv) diz ao player o tipo do vídeo
            val name = if (v.optBoolean("hls")) "video.m3u8" else url.substringBefore('?').substringBefore('#').substringAfterLast('/')
                .replace(Regex("[^A-Za-z0-9._-]"), "").takeLast(80).ifEmpty { "video" }
            streams.put(JSONObject().put("title", v.optString("title")).put("url", "$base/ext/video/$id/$name"))
        }
        return JSONObject().put("streams", streams)
    }
}

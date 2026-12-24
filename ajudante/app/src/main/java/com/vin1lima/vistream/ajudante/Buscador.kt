package com.vin1lima.vistream.ajudante

import android.util.Log
import eu.kanade.tachiyomi.animesource.AnimeSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer

/** Transforma "series/kitsu:46474:1" em vídeos: número do Kitsu -> nome -> busca -> episódio -> vídeos. */
class Buscador(private val sources: () -> List<AnimeSource>) {
    private val client = OkHttpClient()

    fun streams(path: String): JSONArray {
        val m = PATH.matchEntire(path) ?: return JSONArray()
        val episode = m.groupValues[2].toIntOrNull() ?: 1
        val titles = titles(m.groupValues[1])
        if (titles.isEmpty()) return JSONArray()
        val found = runBlocking(Dispatchers.IO) {
            sources().map { s -> async { withTimeoutOrNull(TIMEOUT_MS) { ask(s, titles, episode) }.orEmpty() } }.awaitAll().flatten()
        }
        return JSONArray(found)
    }

    private suspend fun ask(source: AnimeSource, titles: List<String>, episode: Int): List<JSONObject> = try {
        val wanted = titles.map(::plain).toSet()
        // só o nome igual: as fontes devolvem parecidos, e outro anime é pior do que nada
        val anime = titles.firstNotNullOfOrNull { t ->
            source.getSearchAnime(1, t).animes.firstOrNull { plain(it.title) in wanted }
        }
        val ep = anime?.let { source.getEpisodeList(it) }?.firstOrNull { it.episode_number == episode.toFloat() }
        ep?.let { source.getVideoList(it) }.orEmpty().map { v ->
            JSONObject()
                .put("title", "${anime!!.title} - ${ep!!.name}\n${source.name} · ${v.videoTitle}")
                .put("url", v.videoUrl)
                .put("headers", JSONObject(v.headers?.toMap().orEmpty()))
        }
    } catch (e: Throwable) {
        Log.w("AJUDANTE", "${source.name}: $e")
        emptyList()
    }

    private fun titles(kitsuId: String): List<String> = runCatching {
        val req = Request.Builder().url("https://kitsu.io/api/edge/anime/$kitsuId").header("Accept", "application/vnd.api+json").build()
        val attrs = client.newCall(req).execute().use { JSONObject(it.body!!.string()) }.getJSONObject("data").getJSONObject("attributes")
        val all = attrs.getJSONObject("titles")
        (listOf(attrs.optString("canonicalTitle")) + listOf("en_jp", "en").map { all.optString(it) })
            .filter { it.isNotBlank() && it != "null" }.distinct()
    }.onFailure { Log.w("AJUDANTE", "Kitsu: $it") }.getOrDefault(emptyList())

    private fun plain(text: String) =
        Normalizer.normalize(text.lowercase(), Normalizer.Form.NFKD).replace(Regex("[^\\p{L}\\p{N}]+"), "")

    private companion object {
        val PATH = Regex("(?:series|movie)/kitsu:(\\d+)(?::(\\d+))?")
        const val TIMEOUT_MS = 12_000L
    }
}

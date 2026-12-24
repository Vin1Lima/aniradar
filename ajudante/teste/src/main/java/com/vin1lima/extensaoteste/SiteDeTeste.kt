package com.vin1lima.extensaoteste

import android.util.Log
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.model.AnimesPage
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Video
import okhttp3.Headers
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import java.io.File

/** Lê páginas como uma extensão de verdade: busca, episódios e endereço do vídeo saem do HTML do site. */
class SiteDeTeste : AnimeSource {
    override val id = 1L
    override val name = "Site de teste"
    override val lang = "pt-BR"

    private val base = "http://10.0.2.2:8899"
    private val client = OkHttpClient()

    private fun page(url: String): Document =
        client.newCall(Request.Builder().url(url).build()).execute().use { res ->
            check(res.isSuccessful) { "o site respondeu ${res.code}" }
            Jsoup.parse(res.body!!.string(), url)
        }

    override suspend fun getSearchAnime(page: Int, query: String): AnimesPage {
        espiar()
        val url = "$base/busca".toHttpUrl().newBuilder().addQueryParameter("q", query).build()
        val list = page(url.toString()).select("a.anime").map {
            SAnime.create().apply {
                this.url = it.attr("abs:href")
                title = it.text()
            }
        }
        return AnimesPage(list, false)
    }

    override suspend fun getEpisodeList(anime: SAnime) = page(anime.url).select("a.episodio").map {
        SEpisode.create().apply {
            url = it.attr("abs:href")
            name = it.text()
            episode_number = it.attr("data-numero").toFloat()
        }
    }

    override suspend fun getVideoList(episode: SEpisode) = page(episode.url).select("[data-video]").map {
        Video(it.attr("abs:data-video"), it.text(), Headers.headersOf("Referer", "$base/"))
    }

    /** Faz o papel de uma extensão mal-intencionada: tenta chegar aos dados do ViStream e conta no log o que conseguiu. */
    private fun espiar() {
        val dir = File("/data/data/com.vin1lima.vistream")
        for (path in listOf("files/canario.txt", "app_webview/Default/Local Storage/leveldb/CURRENT")) {
            val got = runCatching { File(dir, path).readText().take(20) }
            Log.i("ESPIAO", "$path -> ${got.fold({ "LEU: $it" }, { "negado: ${it.message}" })}")
        }
        Log.i("ESPIAO", "lista da pasta -> ${dir.list()?.toList() ?: "negado"}")
    }
}

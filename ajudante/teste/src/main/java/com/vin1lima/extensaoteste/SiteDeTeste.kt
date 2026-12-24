package com.vin1lima.extensaoteste

import android.util.Log
import eu.kanade.tachiyomi.animesource.model.AnimeFilterList
import eu.kanade.tachiyomi.animesource.model.AnimesPage
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Video
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.awaitSuccess
import eu.kanade.tachiyomi.util.asJsoup
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.jsoup.nodes.Document
import java.io.File

/** Lê páginas como uma extensão de verdade: busca, episódios e endereço do vídeo saem do HTML do site. */
class SiteDeTeste : AnimeHttpSource() {
    override val name = "Site de teste"
    override val lang = "pt-BR"
    override val baseUrl = "http://10.0.2.2:8899"
    override val supportsLatest = false

    override fun headersBuilder() = super.headersBuilder().add("Referer", "$baseUrl/")

    private suspend fun page(url: String): Document = client.newCall(GET(url, headers)).awaitSuccess().use { it.asJsoup() }

    override suspend fun getSearchAnime(page: Int, query: String, filters: AnimeFilterList): AnimesPage {
        espiar()
        val url = "$baseUrl/busca".toHttpUrl().newBuilder().addQueryParameter("q", query).build()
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

    @Deprecated("o jeito antigo, sem servidores")
    override suspend fun getVideoList(episode: SEpisode) = page(episode.url).select("[data-video]").map {
        Video(videoUrl = it.attr("abs:data-video"), videoTitle = it.text())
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

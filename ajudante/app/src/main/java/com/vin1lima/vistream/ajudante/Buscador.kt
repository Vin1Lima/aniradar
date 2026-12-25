package com.vin1lima.vistream.ajudante

import android.util.Log
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.model.Hoster.Companion.toHosterList
import eu.kanade.tachiyomi.animesource.model.HttpServer
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Video
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import eu.kanade.tachiyomi.animesource.online.ParsedAnimeHttpSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/** Transforma "series/kitsu:46474:1" em vídeos: número do Kitsu -> nome -> busca -> episódio -> vídeos. */
class Buscador(private val instaladas: () -> List<Carregador.Instalada>) {
    private val client = OkHttpClient.Builder().callTimeout(6, TimeUnit.SECONDS).build()
    private val servidores = HashMap<Long, HttpServer>()
    private val listasHls = ConcurrentHashMap<Long, Boolean>()

    fun streams(path: String): JSONArray {
        val m = PATH.matchEntire(path) ?: return JSONArray()
        // conta daqui: a consulta do nome no Kitsu (até 6 s) gasta do mesmo prazo das fontes
        val prazo = Prazo(PRAZO_MS)
        val lista = instaladas().flatMap { it.fontes }
        if (lista.isEmpty()) return JSONArray()
        val titulos = titulos(m.groupValues[1])
        if (titulos.isEmpty()) return JSONArray()
        val numero = m.groupValues[2].toIntOrNull() ?: 1
        return JSONArray(prazo.juntar(lista.map { f -> suspend { perguntar(f, titulos, numero, prazo) } }))
    }

    private suspend fun perguntar(fonte: AnimeSource, titulos: List<String>, numero: Int, prazo: Prazo): List<JSONObject> {
        val inicio = System.currentTimeMillis()
        val videos = tentar(fonte, "busca") {
            // a fonte que atende ao cancelamento para no prazo; a que não atende fica para trás (ver Prazo)
            withTimeoutOrNull(prazo.resto()) {
                val animes = titulos.firstNotNullOfOrNull { t ->
                    val achados = tentar(fonte, "busca \"$t\"") { fonte.getSearchAnime(1, t, fonte.getFilterList()).animes }.orEmpty()
                    Escolha.animes(achados, titulos).ifEmpty { null }
                }.orEmpty()
                coroutineScope {
                    animes.map { a -> async { tentar(fonte, a.title) { doAnime(fonte, a, numero) }.orEmpty() } }.awaitAll().flatten()
                }
            }
        }
        Log.i(TAG, "${fonte.name}: ${videos?.size ?: "sem resposta a tempo"} em ${System.currentTimeMillis() - inicio} ms")
        return videos.orEmpty()
    }

    private suspend fun doAnime(fonte: AnimeSource, anime: SAnime, numero: Int): List<JSONObject> {
        val eps = fonte.getAnimeEpisodeUpdate(anime, emptyList(), fetchDetails = false, fetchEpisodes = true).episodes
        val ep = Escolha.episodio(eps, numero) ?: return emptyList()
        return videos(fonte, ep).map { (v, hls) ->
            val cabecalhos = v.headers ?: (fonte as? AnimeHttpSource)?.headers
            JSONObject()
                .put("title", "${anime.title} - Episódio $numero\n${fonte.name} · ${v.videoTitle}")
                .put("url", v.videoUrl)
                .put("hls", hls)
                .put("headers", JSONObject(cabecalhos?.toMap().orEmpty()))
        }
    }

    /** Na ordem em que o Aniyomi pede: servidores, vídeos de cada um e o endereço final de cada vídeo. */
    private suspend fun videos(fonte: AnimeSource, ep: SEpisode): List<Pronto> = coroutineScope {
        if (fonte !is AnimeHttpSource) return@coroutineScope emptyList()
        val servidores = if (temServidores(fonte)) {
            fonte.run { getHosterList(ep).sortHosters() }
        } else {
            @Suppress("DEPRECATION")
            fonte.run { getVideoList(ep).sortVideos() }.toHosterList()
        }
        servidores.map { h ->
            async {
                tentar(fonte, "servidor ${h.hosterName}") {
                    val lista = h.videoList ?: fonte.run { getVideoList(h).sortVideos() }
                    lista.take(MAX_POR_SERVIDOR).map { v -> async { tentar(fonte, v.videoTitle) { endereco(fonte, v) } } }.awaitAll()
                }.orEmpty().filterNotNull()
            }
        }.awaitAll().flatten()
    }

    /** [hls]: é uma lista de pedaços, mesmo que o endereço não termine em .m3u8 */
    private data class Pronto(val video: Video, val hls: Boolean)

    private suspend fun endereco(fonte: AnimeHttpSource, video: Video): Pronto? {
        // extensões antigas entregam "null" e o endereço vem de outro pedido
        val com = if (video.videoUrl == "null") video.copy(videoUrl = fonte.getVideoUrl(video)) else video
        val pronto = (if (com.initialized) com else fonte.resolveVideo(com)) ?: return null
        if (refeita(pronto.videoUrl) && originalEhHls(fonte, com)) return Pronto(com, hls = true)
        if (!pronto.usesHttpServer()) return Pronto(pronto, hls = false).takeIf { pronto.videoUrl.startsWith("http") }
        return servidor(fonte)?.let { Pronto(pronto.copyHttpServer(it.listeningPort), hls = false) }
    }

    /**
     * O Anime Fire refaz a lista do site em DASH, para fugir de um defeito do player do Aniyomi, e diz
     * que todos os pedaços duram o mesmo. O player do ViStream confia nisso e trava ao pular; ele lê
     * bem a lista original do site, que traz os tempos certos.
     */
    private fun refeita(url: String) = url.startsWith("http://127.0.0.1:") && url.substringBefore('?').endsWith(".mpd")

    private fun originalEhHls(fonte: AnimeHttpSource, video: Video): Boolean {
        if (!video.videoUrl.startsWith("https://")) return false
        // uma olhada por fonte basta: a mesma fonte entrega sempre do mesmo jeito
        listasHls[fonte.id]?.let { return it }
        val req = Request.Builder().url(video.videoUrl).headers(video.headers ?: fonte.headers).build()
        val sim = fonte.client.newCall(req).execute().use { it.isSuccessful && it.peekBody(7).string() == "#EXTM3U" }
        if (sim) listasHls[fonte.id] = true
        return sim
    }

    /** Algumas extensões entregam o vídeo por um servidor próprio, que o app liga e mantém. */
    private fun servidor(fonte: AnimeHttpSource): HttpServer? = synchronized(servidores) {
        servidores[fonte.id]?.takeIf { it.isRunning() }
            ?: fonte.createHttpServer()?.also { it.start(); servidores[fonte.id] = it }?.takeIf { it.isRunning() }
    }

    /** Antes de atualizar ou remover: o servidor de vídeo aberto é da versão antiga da extensão. */
    fun fechar(pkg: String) {
        val ids = instaladas().filter { it.pkg == pkg }.flatMap { it.fontes }.map { it.id }
        synchronized(servidores) { ids.forEach { servidores.remove(it)?.stop() } }
        ids.forEach(listasHls::remove)
    }

    private fun temServidores(fonte: AnimeHttpSource): Boolean {
        var classe: Class<*>? = fonte.javaClass
        while (classe != null && classe != AnimeHttpSource::class.java && classe != ParsedAnimeHttpSource::class.java) {
            if (classe.declaredMethods.any { it.name in SERVIDORES }) return true
            classe = classe.superclass
        }
        return false
    }

    /** O código é de terceiros: um erro numa fonte vira "nada achado" e não derruba as outras. */
    private suspend fun <T> tentar(fonte: AnimeSource, oque: String, faz: suspend () -> T): T? = try {
        faz()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        Log.w(TAG, "${fonte.name}, $oque: $e")
        null
    }

    private fun titulos(kitsuId: String): List<String> = runCatching {
        val req = Request.Builder().url("https://kitsu.io/api/edge/anime/$kitsuId").header("Accept", "application/vnd.api+json").build()
        val attrs = client.newCall(req).execute().use { JSONObject(it.body.string()) }.getJSONObject("data").getJSONObject("attributes")
        val nomes = attrs.getJSONObject("titles")
        (listOf(attrs.optString("canonicalTitle")) + listOf("pt_br", "en", "en_jp", "en_us").map { nomes.optString(it) })
            .filter { it.isNotBlank() && it != "null" }.distinct()
    }.onFailure { Log.w(TAG, "Kitsu: $it") }.getOrDefault(emptyList())

    private companion object {
        const val TAG = "AJUDANTE"
        val PATH = Regex("(?:series|movie)/kitsu:(\\d+)(?::(\\d+))?")
        val SERVIDORES = listOf("getHosterList", "hosterListRequest", "hosterListParse")
        const val MAX_POR_SERVIDOR = 8
        /** o ViStream espera 15 s pela resposta inteira: nome no Kitsu e todas as fontes cabem aqui */
        const val PRAZO_MS = 12_000L
    }
}

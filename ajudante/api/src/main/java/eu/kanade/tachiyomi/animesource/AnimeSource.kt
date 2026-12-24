package eu.kanade.tachiyomi.animesource

import eu.kanade.tachiyomi.animesource.model.AnimesPage
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Video

/**
 * O contrato entre o app e uma extensão, com os nomes que o Aniyomi usa. TESTE: só a parte que a
 * extensão de teste precisa. As extensões de verdade pedem o contrato inteiro (AnimeHttpSource,
 * filtros, RxJava, injekt), ainda não feito.
 */
interface AnimeSource {
    val id: Long
    val name: String
    val lang: String get() = ""

    suspend fun getSearchAnime(page: Int, query: String): AnimesPage

    suspend fun getEpisodeList(anime: SAnime): List<SEpisode>

    suspend fun getVideoList(episode: SEpisode): List<Video>
}

/** Uma extensão que traz várias fontes. */
interface AnimeSourceFactory {
    fun createSources(): List<AnimeSource>
}

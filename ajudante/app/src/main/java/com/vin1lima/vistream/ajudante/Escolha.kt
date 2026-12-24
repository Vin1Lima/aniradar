package com.vin1lima.vistream.ajudante

import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import java.text.Normalizer

/** Qual anime e qual episódio da fonte são os pedidos. Na dúvida, nenhum: outro anime é pior do que nada. */
object Escolha {
    // os sites brasileiros separam "Naruto Dublado" de "Naruto"
    private val AUDIO = Regex("\\b(dublado|legendado|dub|leg|todos os episodios|online|hd)\\b")
    private val NUMERO = Regex("\\b(?:episodio|ep)\\.?\\s*0*(\\d+)\\b")

    fun simples(texto: String) = semAcento(texto).replace(AUDIO, "").replace(Regex("[^\\p{L}\\p{N}]+"), "")

    /** todos os de nome igual: a versão dublada e a legendada podem ser páginas diferentes */
    fun animes(achados: List<SAnime>, titulos: List<String>): List<SAnime> {
        val certos = titulos.map(::simples).filter { it.isNotEmpty() }.toSet()
        return achados.filter { simples(it.title) in certos }.distinctBy { it.url }.take(3)
    }

    fun episodio(lista: List<SEpisode>, numero: Int): SEpisode? {
        // a lista vem do mais novo para o mais antigo: com número repetido, a primeira temporada é a última
        return lista.lastOrNull { it.episode_number == numero.toFloat() }
            ?: lista.lastOrNull { it.episode_number < 0 && NUMERO.find(semAcento(it.name))?.groupValues?.get(1)?.toIntOrNull() == numero }
            ?: lista.singleOrNull()?.takeIf { numero == 1 && it.episode_number <= 0 } // filme
    }

    private fun semAcento(texto: String) =
        Normalizer.normalize(texto.lowercase(), Normalizer.Form.NFKD).replace(Regex("\\p{M}+"), "")
}

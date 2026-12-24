package com.vin1lima.vistream.ajudante

import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RegrasTest {
    private fun anime(titulo: String) = SAnime.create().apply { title = titulo; url = "/$titulo" }
    private fun ep(numero: Float, nome: String = "", link: String = nome) =
        SEpisode.create().apply { episode_number = numero; name = nome; url = link }

    @Test fun `a lista so traz as fontes em portugues do Brasil`() {
        val lista = Repositorio.ler(
            """[{"name":"Aniyomi: Fogo","pkg":"a.pt.fogo","apk":"aniyomi-pt.fogo-v16.1.apk","lang":"pt-BR","code":3,"version":"16.3","nsfw":0},
               {"name":"Aniyomi: Outra","pkg":"a.en.outra","apk":"o.apk","lang":"en","code":1,"version":"16.1","nsfw":0},
               {"name":"Aniyomi: Todas","pkg":"a.all.todas","apk":"t.apk","lang":"all","code":1,"version":"16.1","nsfw":0},
               {"name":"Aniyomi: Adulta","pkg":"a.pt.adulta","apk":"a.apk","lang":"pt-BR","code":1,"version":"16.1","nsfw":1}]""",
        )
        assertEquals(listOf("Adulta" to true, "Fogo" to false), lista.map { it.nome to it.adulto })
        assertEquals(3L, lista[1].codigo)
    }

    @Test fun `a lista diz o que esta instalado, o que tem versao nova e o que saiu do repositorio`() {
        fun oferta(pkg: String, codigo: Long) = Oferta(pkg, pkg.uppercase(), "$pkg.apk", codigo, "16.$codigo", false)
        val tem = listOf(
            Carregador.Instalada("a.velha", 1, "16.1", "Velha", false, emptyList(), null),
            Carregador.Instalada("a.sumida", 1, "16.1", "Sumida", true, emptyList(), "quebrou"),
        )
        val lista = juntar(listOf(oferta("a.nova", 3), oferta("a.velha", 2)), tem)
        val linhas = (0 until lista.length()).map { lista.getJSONObject(it) }
        assertEquals(listOf("a.nova", "a.velha", "a.sumida"), linhas.map { it.getString("pkg") })
        assertEquals(listOf(false, true, true), linhas.map { it.getBoolean("instalada") })
        assertEquals(listOf(false, true, false), linhas.map { it.getBoolean("atualizar") })
        assertEquals("Sumida", linhas[2].getString("nome"))
        assertEquals(true, linhas[2].getBoolean("adulto"))
        assertEquals("quebrou", linhas[2].getString("erro"))
    }

    @Test fun `nomes que sairiam da pasta sao recusados`() {
        fun um(pkg: String, apk: String) = Repositorio.ler("""[{"pkg":"$pkg","apk":"$apk","lang":"pt-BR"}]""")
        assertEquals(emptyList<Oferta>(), um("../../x", "a.apk"))
        assertEquals(emptyList<Oferta>(), um("a.b", "../a.apk"))
        assertEquals(emptyList<Oferta>(), um("a.b", "x/y.apk"))
        assertEquals(1, um("a.b", "a-v16.1.apk").size)
    }

    @Test fun `so vale o anime de nome igual, dublado ou legendado`() {
        val titulos = listOf("Sousou no Frieren", "Frieren e a Jornada para o Além")
        val achados = listOf("Frieren e a Jornada para o Alem", "Sousou no Frieren (Dublado)", "Frieren: Mini Animes", "Requiem of the Rose King")
        assertEquals(achados.take(2), Escolha.animes(achados.map(::anime), titulos).map { it.title })
    }

    @Test fun `nome so com letras japonesas nao casa com tudo`() {
        assertEquals(emptyList<SAnime>(), Escolha.animes(listOf(anime("Dublado")), listOf("Online")))
    }

    @Test fun `numero repetido e a primeira temporada`() {
        val lista = listOf(ep(2f, "T2 EP. 2"), ep(1f, "T2 EP. 1"), ep(2f, "T1 EP. 2"), ep(1f, "T1 EP. 1"))
        assertEquals("T1 EP. 1", Escolha.episodio(lista, 1)?.name)
    }

    @Test fun `sem numero, le do nome e, sem achar, nada`() {
        val lista = listOf(ep(-1f, "Episódio 12"), ep(-1f, "Episódio 02"), ep(-1f, "Episódio 1"))
        assertEquals("Episódio 02", Escolha.episodio(lista, 2)?.name)
        assertEquals("Episódio 1", Escolha.episodio(lista, 1)?.name)
        assertNull(Escolha.episodio(lista, 3))
    }

    @Test fun `filme tem um episodio so`() {
        assertEquals("Assistir", Escolha.episodio(listOf(ep(-1f, "Assistir")), 1)?.name)
        assertNull(Escolha.episodio(listOf(ep(-1f, "Assistir")), 2))
    }
}

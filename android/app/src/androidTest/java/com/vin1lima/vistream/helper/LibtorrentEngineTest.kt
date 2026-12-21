package com.vin1lima.vistream.helper

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.assertTrue
import org.libtorrent4j.SessionManager
import org.libtorrent4j.Sha1Hash
import org.libtorrent4j.TorrentFlags
import java.io.File
import java.net.URL

private const val SINTEL = "08ada5a7a6183aae1e09d831df6748d566095a10"

/** A libtorrent de verdade (precisa de internet para baixar o .torrent do Sintel). */
@RunWith(AndroidJUnit4::class)
class LibtorrentEngineTest {
    private lateinit var engine: LibtorrentEngine
    private val sintel by lazy { URL("https://webtorrent.io/torrents/sintel.torrent").readBytes() }

    @Before fun liga() {
        engine = LibtorrentEngine(File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "torrents-teste"))
    }

    @After fun desliga() = engine.destroy()

    // a página consulta o torrent logo depois de adicionar: um 404 ali vira "Este torrent foi encerrado"
    @Test fun torrentPorArquivoApareceLogoDepoisDeAdicionar() {
        val hash = engine.add(TorrentInput.Bytes(sintel))
        assertEquals(SINTEL, hash)
        assertNotNull("o torrent sumiu logo depois de adicionado", engine.info(hash))
    }

    // [RF 2] baixar em ordem é o que faz o começo do episódio chegar primeiro (o teste lê a sessão por dentro)
    @Test fun torrentPorArquivoBaixaEmOrdem() {
        val hash = engine.add(TorrentInput.Bytes(sintel))
        val session = LibtorrentEngine::class.java.getDeclaredField("session").apply { isAccessible = true }.get(engine) as SessionManager
        val flags = session.find(Sha1Hash.parseHex(hash)).flags
        assertTrue("o torrent não está baixando em ordem", flags.and_(TorrentFlags.SEQUENTIAL_DOWNLOAD).non_zero())
    }

    @Test fun magnetApareceLogoDepoisDeAdicionar() {
        val hash = engine.add(TorrentInput.Magnet("magnet:?xt=urn:btih:$SINTEL&dn=Sintel"))
        assertNotNull("o torrent sumiu logo depois de adicionado", engine.info(hash))
    }

    // voltar ao mesmo episódio logo depois de sair dele: tirar e pôr o mesmo torrent
    @Test fun tirarEPorDeNovoOMesmoTorrent() {
        val hash = engine.add(TorrentInput.Bytes(sintel))
        engine.remove(hash)
        engine.add(TorrentInput.Bytes(sintel))
        Thread.sleep(3000)
        assertNotNull("o torrent sumiu depois de posto de novo", engine.info(hash))
    }
}

package com.vin1lima.vistream.helper

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

private const val HASH = "0123456789abcdef0123456789abcdef01234567"

/** Motor de torrent de mentira: um arquivo de vídeo de 1000 bytes, com metadados só se [ready]. */
class FakeEngine(var ready: Boolean = true, var slowMs: Long = 0) : Engine {
    val data = ByteArray(1000) { (it % 251).toByte() }
    /** Arquivo 1: legenda no formato antigo do Windows, como a do Sintel. */
    val sub = "1\n00:00:01,000 --> 00:00:02,000\nVocê tem sorte\n".toByteArray(charset("windows-1252"))
    val added = mutableListOf<TorrentInput>()
    val removed = mutableListOf<String>()

    override fun add(input: TorrentInput): String {
        added += input
        return HASH
    }

    override fun info(hash: String): TorrentStatusInfo? =
        if (hash != HASH) null
        else TorrentStatusInfo(
            infoHash = HASH,
            name = "Sintel",
            ready = ready,
            progress = 0.5,
            numPeers = 3,
            downloadSpeed = 2048,
            uploadSpeed = 0,
            files = if (ready) listOf(FileInfo(0, "Sintel.mkv", 1000, 0.5, true)) else emptyList(),
        )

    override fun open(hash: String, index: Int): OpenFile? =
        if (hash == HASH && index == 1 && ready) object : OpenFile {
            override val name = "Sintel.pt.srt"
            override val length = sub.size.toLong()
            override fun stream(start: Long, end: Long): InputStream =
                ByteArrayInputStream(sub, start.toInt(), (end - start + 1).toInt())
        }
        else if (hash != HASH || index != 0 || !ready) null
        else object : OpenFile {
            override val name = "Sintel.mkv"
            override val length = 1000L
            override fun stream(start: Long, end: Long): InputStream {
                // trecho ainda não baixado: o motor demora para entregar, mas entrega
                if (slowMs > 0) Thread.sleep(slowMs)
                return ByteArrayInputStream(data, start.toInt(), (end - start + 1).toInt())
            }
        }

    override fun remove(hash: String) {
        removed += hash
    }

    var paused = false
    override fun pause() {
        paused = true
    }
    override fun resume() {
        paused = false
    }

    override fun destroy() {}
}

class HelperServerTest {
    companion object {
        init {
            // sem isto o Java não manda o cabeçalho Origin (e o teste não veria a regra de origem)
            System.setProperty("sun.net.http.allowRestrictedHeaders", "true")
        }
    }

    private lateinit var engine: FakeEngine
    private lateinit var server: HelperServer
    private val base get() = "http://127.0.0.1:${server.listeningPort}"

    @Before fun liga() {
        engine = FakeEngine()
        server = HelperServer(engine, fetch = { url, _, _ -> "<rss>$url</rss>".toByteArray() }, version = "0.5.0")
        server.start()
    }

    @After fun desliga() = server.stop()

    private fun request(
        path: String,
        method: String = "GET",
        origin: String? = "https://localhost",
        headers: Map<String, String> = emptyMap(),
        body: String? = null,
    ): HttpURLConnection {
        val c = URL(base + path).openConnection() as HttpURLConnection
        c.requestMethod = method
        origin?.let { c.setRequestProperty("Origin", it) }
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        if (body != null) {
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(body.toByteArray()) }
        }
        return c
    }

    private fun HttpURLConnection.text(): String =
        (if (responseCode >= 400) errorStream else inputStream).bufferedReader().use { it.readText() }

    @Test fun status() {
        val c = request("/status")
        assertEquals(200, c.responseCode)
        val json = JSONObject(c.text())
        assertTrue(json.getBoolean("ok"))
        assertEquals("aniradar-helper", json.getString("name"))
        assertEquals("https://localhost", c.getHeaderField("Access-Control-Allow-Origin"))
    }

    @Test fun adicionaMagnet() {
        val c = request("/torrents", "POST", body = """{"magnet":"magnet:?xt=urn:btih:$HASH"}""")
        assertEquals(200, c.responseCode)
        assertEquals(HASH, JSONObject(c.text()).getString("infoHash"))
        assertEquals(TorrentInput.Magnet("magnet:?xt=urn:btih:$HASH"), engine.added.single())
    }

    // fora do Wi-Fi e com "Cancelar": o torrent nem entra no motor (nada baixa)
    @Test fun semPermissaoDeDadosNaoAdiciona() {
        server.stop()
        server = HelperServer(engine, fetch = { _, _, _ -> ByteArray(0) }, version = "0.5.0", allowDownload = { false })
        server.start()
        val c = request("/torrents", "POST", body = """{"magnet":"magnet:?xt=urn:btih:$HASH"}""")
        assertEquals(409, c.responseCode)
        assertEquals("Você escolheu não usar os dados móveis.", JSONObject(c.text()).getString("error"))
        assertTrue(engine.added.isEmpty())
    }

    @Test fun magnetInvalidoEhRecusado() {
        val c = request("/torrents", "POST", body = """{"magnet":"http://x"}""")
        assertEquals(400, c.responseCode)
        assertEquals("Link magnet inválido.", JSONObject(c.text()).getString("error"))
    }

    // [RF 1] sem metadados ainda: responde na hora com ready=false
    @Test fun infoSemMetadadosRespondeRapido() {
        engine.ready = false
        val t0 = System.nanoTime()
        val c = request("/torrents/$HASH")
        assertEquals(200, c.responseCode)
        val json = JSONObject(c.text())
        assertTrue((System.nanoTime() - t0) / 1_000_000 < 1000)
        assertFalse(json.getBoolean("ready"))
        assertEquals(0, json.getJSONArray("files").length())
    }

    @Test fun infoComArquivos() {
        val json = JSONObject(request("/torrents/$HASH").text())
        val f = json.getJSONArray("files").getJSONObject(0)
        assertEquals("Sintel.mkv", f.getString("name"))
        assertTrue(f.getBoolean("isVideo"))
        assertEquals(3, json.getInt("numPeers"))
    }

    @Test fun torrentDesconhecido() = assertEquals(404, request("/torrents/" + "f".repeat(40)).responseCode)

    @Test fun removeTorrent() {
        assertEquals(200, request("/torrents/$HASH", "DELETE").responseCode)
        assertEquals(listOf(HASH), engine.removed)
    }

    @Test fun trechoDoVideo() {
        val c = request("/stream/$HASH/0", origin = null, headers = mapOf("Range" to "bytes=100-199"))
        assertEquals(206, c.responseCode)
        assertEquals("bytes 100-199/1000", c.getHeaderField("Content-Range"))
        assertEquals("bytes", c.getHeaderField("Accept-Ranges"))
        assertEquals("video/x-matroska", c.contentType)
        val got = c.inputStream.use { it.readBytes() }
        assertEquals(engine.data.copyOfRange(100, 200).toList(), got.toList())
    }

    // [RF 2] trecho que o torrent ainda não tem: espera e entrega, sem 416 nem fim antes da hora
    @Test fun trechoAindaNaoBaixadoEspera() {
        engine.slowMs = 700
        val c = request("/stream/$HASH/0", origin = null, headers = mapOf("Range" to "bytes=900-"))
        assertEquals(206, c.responseCode)
        assertEquals(100, c.inputStream.use { it.readBytes() }.size)
    }

    @Test fun videoInteiroSemRange() {
        val c = request("/stream/$HASH/0", origin = null)
        assertEquals(200, c.responseCode)
        assertEquals(1000, c.inputStream.use { it.readBytes() }.size)
    }

    @Test fun trechoForaDoArquivo() =
        assertEquals(416, request("/stream/$HASH/0", origin = null, headers = mapOf("Range" to "bytes=5000-")).responseCode)

    @Test fun feed() {
        val c = request("/feed?url=" + java.net.URLEncoder.encode("https://nyaa.si/?page=rss", "UTF-8"))
        assertEquals(200, c.responseCode)
        assertEquals("<rss>https://nyaa.si/?page=rss</rss>", c.text())
    }

    /** Há serviço de vídeo que só responde a quem diz de que página veio. */
    @Test fun feedDizDeQuePaginaVeio() {
        server.stop()
        val asked = mutableListOf<Map<String, String>>()
        server = HelperServer(engine, fetch = { _, _, headers -> asked += headers; ByteArray(0) }, version = "0")
        server.start()
        assertEquals(200, request("/feed?url=https%3A%2F%2Fads.test%2F&ua=ViStream&ref=https%3A%2F%2Fsite.test%2F").responseCode)
        assertEquals(200, request("/feed?url=https%3A%2F%2Fads.test%2F").responseCode)
        assertEquals(listOf(mapOf("User-Agent" to "ViStream", "Referer" to "https://site.test/"), emptyMap()), asked)
        // quebra de linha viraria outro cabeçalho; e a origem tem de ser um endereço http
        assertEquals(400, request("/feed?url=https%3A%2F%2Fads.test%2F&ua=a%0D%0AX-Outro%3A1").responseCode)
        assertEquals(400, request("/feed?url=https%3A%2F%2Fads.test%2F&ref=javascript%3Aalert(1)").responseCode)
        assertEquals(2, asked.size)
    }

    @Test fun feedSoHttp() = assertEquals(400, request("/feed?url=file%3A%2F%2F%2Fetc").responseCode)

    // o player do Android lê legenda como UTF-8: o ajudante converte (o mpv do PC detecta sozinho)
    @Test fun legendaSaiEmUtf8() {
        val c = request("/stream/$HASH/1", origin = null)
        assertEquals(200, c.responseCode)
        assertTrue(c.contentType, c.contentType.contains("charset=utf-8"))
        assertTrue(c.inputStream.use { String(it.readBytes(), Charsets.UTF_8) }.contains("Você tem sorte"))
    }

    // a conversão muda o tamanho: com Range a legenda vem inteira, não um pedaço com bytes errados
    @Test fun legendaComRangeVemInteira() {
        val c = request("/stream/$HASH/1", origin = null, headers = mapOf("Range" to "bytes=0-9"))
        assertEquals(200, c.responseCode)
        assertTrue(c.inputStream.use { String(it.readBytes(), Charsets.UTF_8) }.contains("Você tem sorte"))
    }

    /** Outro app do celular alcança 127.0.0.1 e pode inventar a origem: sem a chave do caminho, não entra. */
    @Test fun comChaveSoEntraQuemTemOCaminho() {
        server.stop()
        server = HelperServer(engine, fetch = { url, _, _ -> "<rss>$url</rss>".toByteArray() }, version = "0.5.0", key = "segredo123")
        server.start()
        assertEquals(403, request("/status").responseCode)
        assertEquals(403, request("/feed?url=https://exemplo.com").responseCode)
        assertEquals(403, request("/stream/$HASH/0", origin = null).responseCode)
        assertEquals(403, request("/segredo1234/status").responseCode)
        assertEquals(200, request("/segredo123/status").responseCode)
        assertEquals(200, request("/segredo123/feed?url=https://exemplo.com").responseCode)
        assertEquals(200, request("/segredo123/stream/$HASH/0", origin = null).responseCode)
        assertEquals(403, request("/segredo123/feed?url=https://exemplo.com", origin = null).responseCode)
    }

    /** O endereço e os cabeçalhos de verdade ficam com o player; a página só vê o número do vídeo. */
    @Test fun videosDasExtensoes() {
        server.stop()
        val asked = mutableListOf<String>()
        val answer = """[
            {"title":"Frieren - Episódio 1","url":"https://site.test/v/1.m3u8?t=9","headers":{"Referer":"https://site.test/","Ruim":"a\nb"}},
            {"title":"outro","url":"file:///data/data/segredo"}]"""
        server = HelperServer(engine, fetch = { _, _, _ -> ByteArray(0) }, version = "0", key = "k1", extensions = { asked += it; answer })
        server.start()
        val streams = JSONObject(request("/k1/ext/stream/series/kitsu:46474:1.json").text()).getJSONArray("streams")
        assertEquals(listOf("series/kitsu:46474:1"), asked)
        assertEquals(1, streams.length())
        val url = streams.getJSONObject(0).getString("url")
        assertTrue(url, Regex("$base/k1/ext/video/\\d+/1\\.m3u8").matches(url))
        val video = ExtensionVideos.find(url)!!
        assertEquals("https://site.test/v/1.m3u8?t=9", video.url)
        assertEquals(mapOf("Referer" to "https://site.test/"), video.headers)
        assertEquals(404, request("/k1/ext/stream/../status").responseCode)
        assertEquals(403, request("/ext/stream/series/kitsu:46474:1.json").responseCode)
    }

    /** O endereço do site nem sempre termina em .m3u8; o ajudante avisa, e o nome leva o tipo ao player. */
    @Test fun listaDePedacosSemTerminacao() {
        server.stop()
        val answer = """[{"title":"a","url":"https://site.test/lista/9?t=1","hls":true},{"title":"b","url":"https://site.test/v/9","hls":false}]"""
        server = HelperServer(engine, fetch = { _, _, _ -> ByteArray(0) }, version = "0", key = "k1", extensions = { answer })
        server.start()
        val streams = JSONObject(request("/k1/ext/stream/series/kitsu:1:1.json").text()).getJSONArray("streams")
        val urls = (0..1).map { streams.getJSONObject(it).getString("url") }
        assertTrue(urls[0], urls[0].endsWith("/video.m3u8"))
        assertTrue(urls[1], urls[1].endsWith("/9"))
        assertEquals("https://site.test/lista/9?t=1", ExtensionVideos.find(urls[0])!!.url)
    }

    @Test fun fontesDasExtensoes() {
        server.stop()
        val asked = mutableListOf<String>()
        server = HelperServer(engine, fetch = { _, _, _ -> ByteArray(0) }, version = "0", key = "k1", sources = { action, pkg ->
            asked += "$action $pkg"
            if (pkg == "a.b.ruim") throw HelperException(502, "sem espaço")
            JSONObject().put("instalado", true)
        })
        server.start()
        assertEquals("""{"instalado":true}""", request("/k1/ext/fontes").text())
        assertEquals(200, request("/k1/ext/fontes/a.b.fogo", "POST").responseCode)
        assertEquals(200, request("/k1/ext/fontes/a.b.fogo", "DELETE").responseCode)
        assertEquals(listOf("lista ", "instalar a.b.fogo", "remover a.b.fogo"), asked)
        assertEquals(502, request("/k1/ext/fontes/a.b.ruim", "POST").responseCode)
        // nada além de um nome de pacote chega ao ajudante, e só a página do app pede
        assertEquals(404, request("/k1/ext/fontes/fogo", "POST").responseCode)
        assertEquals(404, request("/k1/ext/fontes/a..b", "POST").responseCode)
        assertEquals(404, request("/k1/ext/fontes/a.b.fogo").responseCode)
        assertEquals(403, request("/k1/ext/fontes", origin = null).responseCode)
        assertEquals(4, asked.size)
    }

    @Test fun semAjudanteNaoHaFontes() {
        assertEquals(false, JSONObject(request("/ext/fontes").text()).getBoolean("instalado"))
        assertEquals(409, request("/ext/fontes/a.b.fogo", "POST").responseCode)
    }

    @Test fun semAjudanteDeExtensoesNaoHaVideos() =
        assertEquals("""{"streams":[]}""", request("/ext/stream/series/kitsu:1:1.json").text())

    @Test fun origemEstranhaEhRecusada() = assertEquals(403, request("/status", origin = "https://site-malicioso.com").responseCode)

    @Test fun semOrigemSoStatusEStream() {
        assertEquals(200, request("/status", origin = null).responseCode)
        assertEquals(403, request("/torrents/$HASH", origin = null).responseCode)
    }

    @Test fun preflightDoNavegador() {
        val c = request("/torrents", "OPTIONS", headers = mapOf("Access-Control-Request-Method" to "POST"))
        assertEquals(204, c.responseCode)
        assertTrue(c.getHeaderField("Access-Control-Allow-Methods").contains("DELETE"))
    }
}

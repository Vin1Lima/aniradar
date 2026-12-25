package com.vin1lima.vistream.helper

import fi.iki.elonen.NanoHTTPD
import com.vin1lima.vistream.player.headerText
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.URI

private const val FEED_MAX = 5 * 1024 * 1024
private const val TORRENT_MAX = 2 * 1024 * 1024

/** A página do app (Capacitor serve as telas em https://localhost). */
const val APP_ORIGIN = "https://localhost"

private val TORRENT_PATH = Regex("^/torrents/([0-9a-f]{40})$")
/** Legendas maiores que isso não são legendas de verdade: vão como arquivo comum. */
private const val MAX_SUBTITLE = 4L * 1024 * 1024
private val EXT_PATH = Regex("^/ext/stream/((?:series|movie)/[a-z]+:\\d+(?::\\d+)?)\\.json$")
/** Uma fonte das extensões, pelo nome do pacote ("eu.kanade.fonte"). */
private val SOURCE_PATH = Regex("^/ext/fontes/([A-Za-z0-9_]+(?:\\.[A-Za-z0-9_]+)+)$")
private val STREAM_PATH = Regex("^/stream/([0-9a-f]{40})/(\\d+)$")

/**
 * O ajudante do celular: as mesmas rotas do ajudante do PC (helper/server.ts), em 127.0.0.1.
 * [fetch] baixa um endereço http(s) com limite de bytes (páginas, feeds RSS e arquivos .torrent), com os
 * cabeçalhos que o app pediu: como se apresentar e de que página diz que veio.
 */
class HelperServer(
    private val engine: Engine,
    private val fetch: (url: String, maxBytes: Int, headers: Map<String, String>) -> ByteArray,
    private val version: String,
    port: Int = 0,
    /** fora do Wi-Fi, espera a pessoa dizer se pode usar os dados móveis (false = não) */
    private val allowDownload: () -> Boolean = { true },
    /**
     * Chave no começo do caminho ("/chave/status"). No celular qualquer app alcança 127.0.0.1 e pode
     * inventar a origem: sem a chave, sorteada a cada abertura, ele não usa o ajudante. Vazia: sem chave.
     */
    private val key: String = "",
    /** vídeos das extensões do Aniyomi, pelo app ajudante (ver Extensions) */
    private val extensions: (path: String) -> String = { "[]" },
    /** "lista", "instalar" ou "remover" uma fonte das extensões; null sem o app ajudante */
    private val sources: (action: String, pkg: String) -> JSONObject? = { _, _ -> null },
) : NanoHTTPD("127.0.0.1", port) {

    override fun serve(session: IHTTPSession): Response {
        val origin = session.headers["origin"]
        val path = if (key.isEmpty()) session.uri else session.uri.removePrefix("/$key")
        val method = session.method
        val hasKey = key.isEmpty() || session.uri.startsWith("/$key/")
        if (!hasKey || !allowed(session, origin, path, method)) {
            return json(Response.Status.FORBIDDEN, JSONObject().put("error", "Origem não permitida."))
        }
        val res = try {
            route(session, path, method)
        } catch (e: HelperException) {
            json(status(e.status), JSONObject().put("error", e.message))
        } catch (e: Exception) {
            json(Response.Status.INTERNAL_ERROR, JSONObject().put("error", e.message ?: "Erro no ajudante."))
        }
        if (origin != null) res.addHeader("Access-Control-Allow-Origin", origin)
        return res
    }

    /** Como no PC: só 127.0.0.1/localhost na porta certa; Origin só a do app; sem Origin, só ler /status e /stream. */
    private fun allowed(session: IHTTPSession, origin: String?, path: String, method: Method): Boolean {
        val host = session.headers["host"]
        if (host != "127.0.0.1:$listeningPort" && host != "localhost:$listeningPort") return false
        if (origin != null) return origin == APP_ORIGIN
        val isRead = method == Method.GET || method == Method.HEAD
        return isRead && (path == "/status" || path.startsWith("/stream/"))
    }

    private fun route(session: IHTTPSession, path: String, method: Method): Response {
        val isRead = method == Method.GET || method == Method.HEAD
        if (method == Method.OPTIONS) {
            return newFixedLengthResponse(Response.Status.NO_CONTENT, null, "").apply {
                addHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
                addHeader("Access-Control-Allow-Headers", "content-type")
                addHeader("Access-Control-Allow-Private-Network", "true")
                addHeader("Access-Control-Max-Age", "600")
            }
        }
        if (isRead && path == "/status") {
            return json(Response.Status.OK, JSONObject().put("ok", true).put("name", "aniradar-helper").put("version", version))
        }
        if (isRead && path == "/feed") {
            val url = httpUrl(session.parameters["url"]?.firstOrNull())
            val body = fetch(url, FEED_MAX, feedHeaders(session))
            return newFixedLengthResponse(Response.Status.OK, "text/plain; charset=utf-8", ByteArrayInputStream(body), body.size.toLong())
                .apply { addHeader("Cache-Control", "no-store") }
        }
        EXT_PATH.matchEntire(path)?.let { m ->
            if (!isRead) return@let
            val base = "http://127.0.0.1:$listeningPort" + if (key.isEmpty()) "" else "/$key"
            return json(Response.Status.OK, ExtensionVideos.toStreams(extensions(m.groupValues[1]), base))
        }
        if (isRead && path == "/ext/fontes") {
            val none = JSONObject().put("instalado", false).put("fontes", JSONArray())
            return json(Response.Status.OK, sources("lista", "") ?: none)
        }
        SOURCE_PATH.matchEntire(path)?.let { m ->
            val action = when (method) {
                Method.POST -> "instalar"
                Method.DELETE -> "remover"
                else -> return@let
            }
            val done = sources(action, m.groupValues[1]) ?: throw HelperException(409, "o app ViStream Extensões não está instalado")
            return json(Response.Status.OK, done)
        }
        if (method == Method.POST && path == "/torrents") {
            if (!allowDownload()) throw HelperException(409, "Você escolheu não usar os dados móveis.")
            val hash = engine.add(readTorrent(session))
            return json(Response.Status.OK, JSONObject().put("infoHash", hash))
        }
        TORRENT_PATH.matchEntire(path)?.let { m ->
            val hash = m.groupValues[1]
            if (isRead) {
                val info = engine.info(hash) ?: throw HelperException(404, "Torrent não encontrado.")
                return json(Response.Status.OK, info.toJson())
            }
            if (method == Method.DELETE) {
                engine.remove(hash)
                return json(Response.Status.OK, JSONObject().put("ok", true))
            }
        }
        STREAM_PATH.matchEntire(path)?.let { m ->
            if (isRead) return stream(session, m.groupValues[1], m.groupValues[2].toInt())
        }
        throw HelperException(404, "Rota não encontrada.")
    }

    private fun stream(session: IHTTPSession, hash: String, index: Int): Response {
        val file = engine.open(hash, index) ?: throw HelperException(404, "Arquivo não encontrado.")
        if (isSubtitleFile(file.name) && file.length <= MAX_SUBTITLE) return subtitle(file)
        val type = videoType(file.name)
        val res = when (val range = parseRange(session.headers["range"], file.length)) {
            RangeResult.Unsatisfiable ->
                newFixedLengthResponse(Response.Status.RANGE_NOT_SATISFIABLE, type, "")
                    .apply { addHeader("Content-Range", "bytes */${file.length}") }
            RangeResult.Full ->
                newFixedLengthResponse(Response.Status.OK, type, lazy(session) { file.stream(0, file.length - 1) }, file.length)
            is RangeResult.Partial ->
                newFixedLengthResponse(
                    Response.Status.PARTIAL_CONTENT,
                    type,
                    lazy(session) { file.stream(range.start, range.end) },
                    range.end - range.start + 1,
                ).apply { addHeader("Content-Range", "bytes ${range.start}-${range.end}/${file.length}") }
        }
        res.addHeader("Accept-Ranges", "bytes")
        res.addHeader("Cache-Control", "no-store")
        return res
    }

    /**
     * Legenda vai inteira e em UTF-8 (o player do Android não detecta o formato do texto, o mpv do PC
     * sim). A conversão muda o tamanho, então Range não vale aqui: sempre o arquivo todo.
     */
    private fun subtitle(file: OpenFile): Response {
        val bytes = subtitleUtf8(file.stream(0, file.length - 1).use { it.readBytes() })
        val res = newFixedLengthResponse(Response.Status.OK, "text/plain; charset=utf-8", bytes.inputStream(), bytes.size.toLong())
        res.addHeader("Cache-Control", "no-store")
        return res
    }

    /** O corpo só é aberto (e as peças pedidas) quando o vídeo vai mesmo ser enviado: HEAD não baixa nada. */
    private fun lazy(session: IHTTPSession, open: () -> InputStream): InputStream =
        if (session.method == Method.HEAD) ByteArrayInputStream(ByteArray(0)) else LazyStream(open)

    private class LazyStream(private val open: () -> InputStream) : InputStream() {
        private val inner by kotlin.lazy { open() }

        override fun read() = inner.read()

        override fun read(b: ByteArray, off: Int, len: Int) = inner.read(b, off, len)

        override fun close() = inner.close()
    }

    private fun readTorrent(session: IHTTPSession): TorrentInput {
        val type = session.headers["content-type"].orEmpty().substringBefore(';').trim().lowercase()
        val body = readBody(session, TORRENT_MAX)
        if (type == "application/json") {
            val data = runCatching { JSONObject(String(body, Charsets.UTF_8)) }
                .getOrElse { throw HelperException(400, "JSON inválido.") }
            val magnet = data.opt("magnet")
            if (magnet is String) {
                if (!Regex("^magnet:\\?", RegexOption.IGNORE_CASE).containsMatchIn(magnet.trim())) {
                    throw HelperException(400, "Link magnet inválido.")
                }
                return TorrentInput.Magnet(magnet.trim())
            }
            if (data.has("url")) return TorrentInput.Bytes(fetch(httpUrl(data.opt("url") as? String), TORRENT_MAX, emptyMap()))
            throw HelperException(400, "Envie um magnet, um endereço de .torrent ou o arquivo .torrent.")
        }
        if (body.isEmpty()) throw HelperException(400, "Arquivo .torrent vazio.")
        return TorrentInput.Bytes(body)
    }

    private fun readBody(session: IHTTPSession, max: Int): ByteArray {
        val length = session.headers["content-length"]?.toLongOrNull() ?: 0L
        if (length > max) throw HelperException(413, "Arquivo grande demais.")
        val out = ByteArray(length.toInt())
        var read = 0
        while (read < out.size) {
            val n = session.inputStream.read(out, read, out.size - read)
            if (n < 0) break
            read += n
        }
        return out.copyOf(read)
    }

    private fun feedHeaders(session: IHTTPSession): Map<String, String> = buildMap {
        session.parameters["ua"]?.firstOrNull()?.let {
            put("User-Agent", headerText(it) ?: throw HelperException(400, "Identificação inválida."))
        }
        session.parameters["ref"]?.firstOrNull()?.let { put("Referer", httpUrl(it)) }
    }

    private fun httpUrl(value: String?): String {
        val uri = value?.let { runCatching { URI(it) }.getOrNull() }
        if (uri == null || (uri.scheme != "http" && uri.scheme != "https") || uri.host.isNullOrEmpty()) {
            throw HelperException(400, "Endereço inválido: use http ou https.")
        }
        return value
    }

    private fun json(status: Response.IStatus, body: Any): Response =
        newFixedLengthResponse(status, "application/json; charset=utf-8", body.toString())
            .apply { addHeader("Cache-Control", "no-store") }

    private fun status(code: Int): Response.IStatus =
        Response.Status.lookup(code) ?: object : Response.IStatus {
            override fun getDescription() = "$code"
            override fun getRequestStatus() = code
        }
}

private fun TorrentStatusInfo.toJson() = JSONObject()
    .put("infoHash", infoHash)
    .put("name", name)
    .put("ready", ready)
    .put("progress", progress)
    .put("numPeers", numPeers)
    .put("downloadSpeed", downloadSpeed)
    .put("uploadSpeed", uploadSpeed)
    .put(
        "files",
        JSONArray(
            files.map {
                JSONObject()
                    .put("index", it.index)
                    .put("name", it.name)
                    .put("length", it.length)
                    .put("progress", it.progress)
                    .put("isVideo", it.isVideo)
            },
        ),
    )

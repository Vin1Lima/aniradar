package com.vin1lima.vistream.helper

import org.libtorrent4j.AnnounceEntry
import org.libtorrent4j.Priority
import org.libtorrent4j.SessionHandle
import org.libtorrent4j.SessionManager
import org.libtorrent4j.SessionParams
import org.libtorrent4j.SettingsPack
import org.libtorrent4j.Sha1Hash
import org.libtorrent4j.TorrentFlags
import org.libtorrent4j.TorrentHandle
import org.libtorrent4j.TorrentInfo
import org.libtorrent4j.swig.settings_pack
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.RandomAccessFile
import java.util.Timer
import java.util.TimerTask

/**
 * Motor de torrent do celular (libtorrent). Como o do PC: um torrent por vez, download em ordem e,
 * quando o player pede um trecho, as peças daquele ponto vêm primeiro.
 */
class LibtorrentEngine(private val root: File, private val state: StateStore? = null) : Engine {
    private val session = SessionManager(false)
    private var current: String? = null
    private val timer = Timer("torrent-state", true)
    private var saveTask: TimerTask? = null

    init {
        root.deleteRecursively()
        root.mkdirs()
        // começa com o que a rede ensinou da última vez (nós do DHT); sem isso, ou estragado, do zero
        val params = state?.read()?.let { runCatching { SessionParams(it) }.getOrNull() } ?: SessionParams()
        params.setSettings(streamSettings())
        session.start(params)
    }

    private fun handle(hash: String): TorrentHandle? =
        runCatching { session.find(Sha1Hash.parseHex(hash)) }.getOrNull()?.takeIf { it.isValid }

    @Synchronized
    override fun add(input: TorrentInput): String {
        val hash = when (input) {
            is TorrentInput.Magnet -> magnetHash(input.uri) ?: throw HelperException(400, "Link magnet inválido.")
            is TorrentInput.Bytes -> runCatching { TorrentInfo.bdecode(input.data) }
                .getOrElse { throw HelperException(400, "Arquivo .torrent inválido.") }
                .infoHash().toHex()
        }
        val removed = current?.takeIf { it != hash }?.also { remove(it) } != null
        if (handle(hash) == null) {
            // depois de apagar o vídeo anterior, que devolve o espaço dele
            val low = if (removed) lowSpaceAfterRemoval({ root.usableSpace }) else lowSpace(root.usableSpace)
            low?.let { throw HelperException(507, it) }
            val dir = File(root, hash).apply { mkdirs() }
            when (input) {
                is TorrentInput.Magnet ->
                    session.download(StreamTuning.withTrackers(input.uri), dir, TorrentFlags.SEQUENTIAL_DOWNLOAD)
                is TorrentInput.Bytes -> session.download(TorrentInfo.bdecode(input.data), dir)
            }
            handle(hash)?.let { th ->
                th.setFlags(TorrentFlags.SEQUENTIAL_DOWNLOAD)
                if (input is TorrentInput.Bytes) {
                    val have = th.trackers().map { it.url() }.toSet()
                    StreamTuning.PUBLIC_TRACKERS.filter { it !in have }.forEach { th.addTracker(AnnounceEntry(it)) }
                }
            }
        }
        current = hash
        scheduleSave()
        return hash
    }

    /** Guarda o que a sessão sabe da rede (também 2 min depois de um torrent começar: o app pode ser morto). */
    fun saveState() {
        val store = state ?: return
        runCatching { session.saveState()?.let { store.write(it) } }
    }

    private fun scheduleSave() {
        if (state == null) return
        saveTask?.cancel()
        saveTask = object : TimerTask() {
            override fun run() = saveState()
        }.also { timer.schedule(it, SAVE_AFTER_MS) }
    }

    override fun info(hash: String): TorrentStatusInfo? {
        val th = handle(hash) ?: return null
        val status = th.status()
        val ti = if (status.hasMetadata()) th.torrentFile() else null
        val files = if (ti == null) emptyList() else {
            val fs = ti.files()
            val done = runCatching { th.fileProgress(TorrentHandle.PIECE_GRANULARITY) }.getOrNull()
            (0 until fs.numFiles()).map { i ->
                val size = fs.fileSize(i)
                FileInfo(
                    index = i,
                    name = fs.fileName(i),
                    length = size,
                    progress = if (size <= 0 || done == null) 0.0 else (done[i].toDouble() / size).coerceIn(0.0, 1.0),
                    isVideo = isVideoFile(fs.fileName(i)),
                )
            }
        }
        return TorrentStatusInfo(
            infoHash = hash,
            name = ti?.name() ?: status.name() ?: hash,
            ready = ti != null,
            progress = status.progress().toDouble(),
            numPeers = status.numPeers(),
            downloadSpeed = status.downloadRate().toLong(),
            uploadSpeed = status.uploadRate().toLong(),
            files = files,
        )
    }

    override fun fileName(hash: String, index: Int): String? {
        val files = handle(hash)?.torrentFile()?.files() ?: return null
        return if (index in 0 until files.numFiles()) files.fileName(index) else null
    }

    override fun open(hash: String, index: Int): OpenFile? {
        val th = handle(hash) ?: return null
        val ti = th.torrentFile() ?: return null
        val fs = ti.files()
        if (index !in 0 until fs.numFiles()) return null
        // como no PC: baixa o arquivo escolhido e deixa de lado os outros vídeos do pacote
        val opensVideo = isVideoFile(fs.fileName(index))
        val priorities = Array(fs.numFiles()) { i ->
            when {
                i == index -> Priority.DEFAULT
                opensVideo && isVideoFile(fs.fileName(i)) -> Priority.IGNORE
                else -> th.filePriority(i)
            }
        }
        th.prioritizeFiles(priorities)
        // o começo e o fim primeiro: o player lê o início e, em .mkv/.mp4, o índice que fica no fim
        val size = fs.fileSize(index)
        if (size > 0) {
            val first = (fs.fileOffset(index) / ti.pieceLength()).toInt()
            val last = ((fs.fileOffset(index) + size - 1) / ti.pieceLength()).toInt()
            StreamTuning.edgePieces(first, last, ti.pieceLength()).forEachIndexed { i, pc ->
                if (!th.havePiece(pc)) th.setPieceDeadline(pc, i * 200)
            }
        }
        val file = File(th.savePath(), fs.filePath(index))
        return PieceFile(th, ti, fs.fileName(index), fs.fileSize(index), fs.fileOffset(index), file)
    }

    override fun pause() = session.pause()

    override fun resume() = session.resume()

    @Synchronized
    override fun remove(hash: String) {
        handle(hash)?.let { session.remove(it, SessionHandle.DELETE_FILES) }
        File(root, hash).deleteRecursively()
        if (current == hash) current = null
    }

    @Synchronized
    override fun destroy() {
        current?.let { remove(it) }
        timer.cancel()
        saveState()
        runCatching { session.stop() }
        root.deleteRecursively()
    }

    /** Arquivo dentro do torrent: a leitura espera as peças chegarem, pedindo-as antes das outras. */
    private class PieceFile(
        private val th: TorrentHandle,
        private val ti: TorrentInfo,
        override val name: String,
        override val length: Long,
        private val offset: Long,
        private val file: File,
    ) : OpenFile {
        override fun stream(start: Long, end: Long): InputStream = PieceStream(start, end)

        private inner class PieceStream(private var pos: Long, private val end: Long) : InputStream() {
            private var raf: RandomAccessFile? = null
            @Volatile private var closed = false

            private fun pieceAt(p: Long) = ((offset + p) / ti.pieceLength()).toInt()

            /** Espera a peça do ponto [p], com as próximas na frente da fila (prazos curtos). */
            private fun waitFor(p: Long) {
                val piece = pieceAt(p)
                if (th.havePiece(piece)) return
                val last = pieceAt(end)
                val ahead = StreamTuning.AHEAD_PIECES
                for ((i, pc) in (piece..minOf(piece + ahead, last)).withIndex()) th.setPieceDeadline(pc, i * 300)
                val giveUp = System.currentTimeMillis() + WAIT_MS
                while (!th.havePiece(piece)) {
                    if (closed) throw IOException("fechado")
                    if (!th.isValid) throw IOException("o torrent foi removido")
                    if (System.currentTimeMillis() > giveUp) throw IOException("a peça não chegou a tempo")
                    Thread.sleep(100)
                }
            }

            override fun read(): Int {
                val one = ByteArray(1)
                return if (read(one, 0, 1) < 0) -1 else one[0].toInt() and 0xff
            }

            override fun read(b: ByteArray, off: Int, len: Int): Int {
                if (pos > end) return -1
                waitFor(pos)
                // lê só até o fim da peça atual (a próxima pode ainda não ter chegado)
                val pieceEnd = (pieceAt(pos).toLong() + 1) * ti.pieceLength() - offset - 1
                val n = minOf(len.toLong(), end - pos + 1, pieceEnd - pos + 1).toInt()
                val r = raf ?: RandomAccessFile(file, "r").also { raf = it }
                r.seek(pos)
                val got = r.read(b, off, n)
                if (got > 0) pos += got
                return got
            }

            override fun close() {
                closed = true
                raf?.close()
            }
        }
    }

    companion object {
        /** A configuração da libtorrent para assistir enquanto baixa (ver [StreamTuning]). */
        fun streamSettings(): SettingsPack {
            val pack = SettingsPack().activeDownloads(1)
            pack.setDhtBootstrapNodes(StreamTuning.DHT_BOOTSTRAP)
            for ((name, value) in StreamTuning.INT_SETTINGS) {
                val key = settings_pack.int_types::class.java.getField(name).get(null) as settings_pack.int_types
                pack.setInteger(key.swigValue(), value)
            }
            for ((name, value) in StreamTuning.BOOL_SETTINGS) {
                val key = settings_pack.bool_types::class.java.getField(name).get(null) as settings_pack.bool_types
                pack.setBoolean(key.swigValue(), value)
            }
            return pack
        }

        private const val SAVE_AFTER_MS = 2 * 60_000L
        private const val WAIT_MS = 10 * 60 * 1000L

        /** Info hash de um magnet (hex de 40 ou base32 de 32 caracteres), em hex minúsculo. */
        fun magnetHash(uri: String): String? {
            val xt = Regex("xt=urn:btih:([A-Za-z0-9]+)").find(uri)?.groupValues?.get(1) ?: return null
            return when (xt.length) {
                40 -> xt.lowercase().takeIf { it.all { c -> c in '0'..'9' || c in 'a'..'f' } }
                32 -> base32ToHex(xt.uppercase())
                else -> null
            }
        }

        private fun base32ToHex(s: String): String? {
            val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
            var bits = 0
            var value = 0
            val out = StringBuilder()
            for (c in s) {
                val v = alphabet.indexOf(c).takeIf { it >= 0 } ?: return null
                value = (value shl 5) or v
                bits += 5
                if (bits >= 8) {
                    bits -= 8
                    out.append("%02x".format((value shr bits) and 0xff))
                }
            }
            return out.toString().takeIf { it.length == 40 }
        }
    }
}

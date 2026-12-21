package com.vin1lima.vistream.helper

import java.io.InputStream

/** O que o app manda baixar: um link magnet ou o conteúdo de um arquivo .torrent. */
sealed interface TorrentInput {
    data class Magnet(val uri: String) : TorrentInput

    class Bytes(val data: ByteArray) : TorrentInput
}

data class FileInfo(
    val index: Int,
    val name: String,
    val length: Long,
    val progress: Double,
    val isVideo: Boolean,
)

/** Mesmo formato do GET /torrents/:hash do ajudante do PC (src/lib/helper.ts, TorrentInfo). */
data class TorrentStatusInfo(
    val infoHash: String,
    val name: String,
    val ready: Boolean,
    val progress: Double,
    val numPeers: Int,
    val downloadSpeed: Long,
    val uploadSpeed: Long,
    val files: List<FileInfo>,
)

/** Um arquivo do torrent aberto para o player. [stream] espera os pedaços que faltam. */
interface OpenFile {
    val name: String
    val length: Long

    /** Bytes de [start] até [end], inclusive. */
    fun stream(start: Long, end: Long): InputStream
}

/** Erro com código HTTP e texto para o app mostrar. */
class HelperException(val status: Int, message: String) : Exception(message)

/** O motor de torrent por trás do ajudante (a libtorrent no aparelho; um falso nos testes). */
interface Engine {
    fun add(input: TorrentInput): String

    fun info(hash: String): TorrentStatusInfo?

    fun open(hash: String, index: Int): OpenFile?

    fun remove(hash: String)

    /** Para de baixar e de enviar (sem perder o que baixou) até [resume]. */
    fun pause()

    fun resume()

    fun destroy()
}

private val VIDEO_TYPES = mapOf(
    "mp4" to "video/mp4",
    "m4v" to "video/mp4",
    "webm" to "video/webm",
    "mkv" to "video/x-matroska",
    "mov" to "video/quicktime",
    "avi" to "video/x-msvideo",
    "ogv" to "video/ogg",
)

private fun extension(name: String) = name.substringAfterLast('.', "").lowercase()

fun isVideoFile(name: String) = extension(name) in VIDEO_TYPES

fun videoType(name: String) = VIDEO_TYPES[extension(name)] ?: "application/octet-stream"

package com.vin1lima.vistream.helper

import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

private val SUBTITLE = Regex("\\.(srt|ass|ssa|vtt|sub)$", RegexOption.IGNORE_CASE)

fun isSubtitleFile(name: String): Boolean = SUBTITLE.containsMatchIn(name)

/**
 * Texto de legenda em UTF-8, que é o que o player do Android lê. UTF-8 fica como está; UTF-16 com
 * marca é convertido; o resto é lido como Windows-1252 (Latin-1), comum em legendas em português.
 */
fun subtitleUtf8(bytes: ByteArray): ByteArray {
    if (bytes.size >= 2) {
        val b0 = bytes[0].toInt() and 0xFF
        val b1 = bytes[1].toInt() and 0xFF
        if (b0 == 0xFF && b1 == 0xFE) return String(bytes, 2, bytes.size - 2, Charsets.UTF_16LE).toByteArray(Charsets.UTF_8)
        if (b0 == 0xFE && b1 == 0xFF) return String(bytes, 2, bytes.size - 2, Charsets.UTF_16BE).toByteArray(Charsets.UTF_8)
    }
    val strict = Charsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
    return try {
        strict.decode(ByteBuffer.wrap(bytes))
        bytes
    } catch (_: CharacterCodingException) {
        String(bytes, Charset.forName("windows-1252")).toByteArray(Charsets.UTF_8)
    }
}

package com.vin1lima.vistream.helper

import java.io.File

/**
 * Onde o torrent guarda o que aprendeu da rede (nós do DHT) entre uma abertura do app e outra.
 * A escrita é atômica (arquivo temporário e troca de nome); arquivo vazio ou ausente vale "sem estado".
 */
class StateStore(private val file: File) {
    fun read(): ByteArray? =
        runCatching { file.takeIf { it.isFile }?.readBytes() }.getOrNull()?.takeIf { it.isNotEmpty() }

    fun write(bytes: ByteArray) {
        val tmp = File(file.path + ".tmp")
        file.parentFile?.mkdirs()
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(file)) {
            file.delete()
            if (!tmp.renameTo(file)) {
                tmp.copyTo(file, overwrite = true)
                tmp.delete()
            }
        }
    }
}

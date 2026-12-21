package com.vin1lima.vistream.helper

/** Resultado de um cabeçalho Range para um arquivo de [length] bytes. */
sealed interface RangeResult {
    /** sem Range (ou um que não se entende): o arquivo inteiro, com 200 */
    data object Full : RangeResult

    /** bytes de [start] a [end], inclusive, com 206 */
    data class Partial(val start: Long, val end: Long) : RangeResult

    /** começa depois do fim do arquivo: 416 */
    data object Unsatisfiable : RangeResult
}

private val RANGE = Regex("""^bytes=(\d*)-(\d*)$""")

fun parseRange(header: String?, length: Long): RangeResult {
    val m = header?.trim()?.let { RANGE.matchEntire(it) } ?: return RangeResult.Full
    val (from, to) = m.destructured
    if (from.isEmpty() && to.isEmpty()) return RangeResult.Full
    if (from.isEmpty()) {
        // "bytes=-500": os últimos 500 bytes
        val suffix = to.toLongOrNull() ?: return RangeResult.Full
        if (suffix == 0L || length == 0L) return RangeResult.Unsatisfiable
        return RangeResult.Partial(maxOf(0, length - suffix), length - 1)
    }
    val start = from.toLongOrNull() ?: return RangeResult.Full
    if (start >= length) return RangeResult.Unsatisfiable
    val end = if (to.isEmpty()) length - 1 else (to.toLongOrNull() ?: return RangeResult.Full).coerceAtMost(length - 1)
    if (end < start) return RangeResult.Full
    return RangeResult.Partial(start, end)
}

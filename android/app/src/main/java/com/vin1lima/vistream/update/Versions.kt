package com.vin1lima.vistream.update

private fun parts(version: String): List<Int> =
    version.trim().removePrefix("v").split('.').take(3).map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
        .let { it + List(3 - it.size) { 0 } }

/** [latest] é mais nova que [current]? (major.minor.patch, com ou sem "v") */
fun isNewer(latest: String, current: String): Boolean {
    val a = parts(latest)
    val b = parts(current)
    for (i in 0 until 3) if (a[i] != b[i]) return a[i] > b[i]
    return false
}

/** Só daqui o app baixa a atualização. */
const val RELEASES = "https://github.com/Vin1Lima/aniradar/releases/download/"

/** Endereço do ViStream-<versão>.apk entre os arquivos (nome, endereço) da release, se vier de [from]. */
fun apkUrl(assets: List<Pair<String, String>>, version: String, from: String = RELEASES): String? =
    assets.firstOrNull { it.first == "ViStream-$version.apk" }?.second?.takeIf { it.startsWith(from) }

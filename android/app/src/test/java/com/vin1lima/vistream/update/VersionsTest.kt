package com.vin1lima.vistream.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VersionsTest {
    @Test fun maiorNaMenor() = assertTrue(isNewer("0.5.0", "0.4.1"))

    @Test fun dezDepoisDeNove() = assertTrue(isNewer("0.10.0", "0.9.9"))

    @Test fun igualNaoOferece() = assertFalse(isNewer("0.5.0", "0.5.0"))

    @Test fun maisVelhaNaoOferece() = assertFalse(isNewer("0.4.1", "0.5.0"))

    @Test fun tagComV() = assertTrue(isNewer("v0.5.1", "0.5.0"))

    @Test fun nomeDoApkDaRelease() {
        val assets = listOf(
            "ViStream-Setup-0.5.0.exe" to "https://x/exe",
            "ViStream-0.5.0.apk" to "${RELEASES}v0.5.0/ViStream-0.5.0.apk",
            "latest.yml" to "https://x/yml",
        )
        assertEquals("${RELEASES}v0.5.0/ViStream-0.5.0.apk", apkUrl(assets, "0.5.0"))
    }

    @Test fun apkDeOutroEnderecoNaoServe() {
        for (bad in listOf("https://x/apk", "http://github.com/Vin1Lima/aniradar/releases/download/v0.5.0/ViStream-0.5.0.apk")) {
            assertNull(bad, apkUrl(listOf("ViStream-0.5.0.apk" to bad), "0.5.0"))
        }
    }

    @Test fun releaseSemApk() = assertNull(apkUrl(listOf("ViStream-Setup-0.5.0.exe" to "https://x/exe"), "0.5.0"))
}

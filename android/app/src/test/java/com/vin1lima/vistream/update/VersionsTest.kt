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
            "ViStream-0.5.0.apk" to "https://x/apk",
            "latest.yml" to "https://x/yml",
        )
        assertEquals("https://x/apk", apkUrl(assets, "0.5.0"))
    }

    @Test fun releaseSemApk() = assertNull(apkUrl(listOf("ViStream-Setup-0.5.0.exe" to "https://x/exe"), "0.5.0"))
}

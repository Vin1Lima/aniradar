package com.vin1lima.vistream.helper

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MagnetHashTest {
    // Sintel (domínio público), o mesmo torrent nos dois formatos de info hash
    private val hex = "08ada5a7a6183aae1e09d831df6748d566095a10"

    @Test fun hashHex() =
        assertEquals(hex, LibtorrentEngine.magnetHash("magnet:?xt=urn:btih:08ADA5A7A6183AAE1E09D831DF6748D566095A10&dn=Sintel"))

    @Test fun hashBase32() =
        assertEquals(hex, LibtorrentEngine.magnetHash("magnet:?xt=urn:btih:BCW2LJ5GDA5K4HQJ3AY56Z2I2VTASWQQ&dn=Sintel"))

    @Test fun semHash() = assertNull(LibtorrentEngine.magnetHash("magnet:?dn=Sintel"))
}

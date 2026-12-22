package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LoadingBufferTest {
    @Test fun valoresDoDesenho() {
        assertEquals(Loading.Buffer(minMs = 15_000, maxMs = 60_000, playMs = 1_500, rebufferMs = 3_000), Loading.BUFFER)
    }

    @Test fun regrasDoMedia3() {
        val b = Loading.BUFFER
        assertTrue(b.playMs <= b.minMs)
        assertTrue(b.rebufferMs <= b.minMs)
        assertTrue(b.minMs <= b.maxMs)
    }
}

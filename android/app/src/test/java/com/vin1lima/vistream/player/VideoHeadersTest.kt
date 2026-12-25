package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VideoHeadersTest {
    @Test fun textoDeCabecalho() {
        assertEquals("ViStream", headerText("ViStream"))
        assertNull(headerText("a\r\nX-Outro: 1"))
        assertNull(headerText("ação"))
        assertNull(headerText(""))
        assertNull(headerText(null))
        assertNull(headerText("x".repeat(201)))
    }
}

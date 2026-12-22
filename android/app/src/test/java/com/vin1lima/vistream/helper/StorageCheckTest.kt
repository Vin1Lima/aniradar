package com.vin1lima.vistream.helper

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StorageCheckTest {
    private val mb = 1024L * 1024

    @Test fun comEspacoNaoReclama() {
        assertNull(lowSpace(500 * mb))
        assertNull(lowSpace(20_000 * mb))
    }

    @Test fun poucoEspacoDizQuantoTem() {
        assertEquals(
            "Só há 120 MB livres no celular, pouco para baixar o vídeo. Libere espaço e tente de novo.",
            lowSpace(120 * mb),
        )
    }

    /** o sistema às vezes não sabe responder (0): não impede de assistir */
    @Test fun semRespostaDoSistemaSegue() {
        assertNull(lowSpace(0))
    }
}

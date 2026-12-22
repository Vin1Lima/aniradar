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

class SpaceAfterRemovalTest {
    private val mb = 1024L * 1024

    /** o Android só devolve o espaço do vídeo anterior quando os arquivos dele fecham */
    @Test fun esperaOEspacoDoVideoAnterior() {
        val free = ArrayDeque(listOf(100 * mb, 100 * mb, 900 * mb))
        var waits = 0
        assertNull(lowSpaceAfterRemoval({ free.removeFirst() }) { waits++ })
        assertEquals(2, waits)
    }

    @Test fun desisteDepoisDeUmTempo() {
        var waits = 0
        assertEquals(lowSpace(100 * mb), lowSpaceAfterRemoval({ 100 * mb }) { waits++ })
        assertEquals(10, waits)
    }
}

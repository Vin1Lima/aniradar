package com.vin1lima.vistream.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SubStyleTest {
    @Test fun semEscolhaFicaOPadrao() {
        val s = subStyle(null, null, null, raised = false, force = false)
        assertEquals(SubStyle(), s)
        assertFalse(s.painted)
    }

    @Test fun valorDesconhecidoViraPadrao() {
        assertEquals(SubStyle(), subStyle("gigante", "verde", "xadrez", raised = false, force = false))
    }

    @Test fun grandeAmarelaComFundo() {
        val s = subStyle("large", "yellow", "shade", raised = true, force = true)
        assertEquals(SubStyle(size = 1.3f, color = 0xFFFFE94A.toInt(), back = 0x99000000.toInt(), raised = true, force = true), s)
        assertTrue(s.painted)
        assertEquals(0.8f, subStyle("small", null, null, false, false).size)
        assertEquals(1.6f, subStyle("huge", null, null, false, false).size)
        assertEquals(0xFF000000.toInt(), subStyle(null, null, "solid", false, false).back)
    }

    @Test fun maisAltaSobeAFalaENaoOLetreiro() {
        assertEquals(0.84f, raisedLine(0.95f, fromBottom = true))
        assertEquals(0.3f, raisedLine(0.3f, fromBottom = true))
        assertEquals(0.95f, raisedLine(0.95f, fromBottom = false))
    }
}

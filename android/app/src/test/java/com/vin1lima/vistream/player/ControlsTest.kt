package com.vin1lima.vistream.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ControlsTest {
    @Test fun controlesSoComOVideoNaTela() {
        assertTrue(controlsAllowed(loading = false, ended = false, failed = false, leaving = false))
    }

    @Test fun semControlesPorBaixoDosCartoes() {
        assertFalse("carregando", controlsAllowed(loading = true, ended = false, failed = false, leaving = false))
        assertFalse("fim do episódio", controlsAllowed(loading = false, ended = true, failed = false, leaving = false))
        assertFalse("erro", controlsAllowed(loading = false, ended = false, failed = true, leaving = false))
    }

    /** pediu o próximo: o episódio que sai não volta a tocar por um toque no botão de pausa */
    @Test fun semControlesDepoisDePedirOProximo() {
        assertFalse(controlsAllowed(loading = false, ended = false, failed = false, leaving = true))
    }

    @Test fun primeiroQuadroAvisaUmaVezSo() {
        assertTrue(reportsStart(started = false, leaving = false))
        assertFalse(reportsStart(started = true, leaving = false))
    }

    /** o episódio que a pessoa deixou não pode contar como o começo do próximo, que a página ainda procura */
    @Test fun videoQueSaiNaoAvisaQueComecou() {
        assertFalse(reportsStart(started = false, leaving = true))
        assertFalse(reportsStart(started = true, leaving = true))
    }
}

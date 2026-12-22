package com.vin1lima.vistream.player

import androidx.media3.common.Player
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ScreenOnTest {
    @Test fun acesaCarregandoETocando() {
        assertTrue(keepScreenOn(loading = true, playWhenReady = false, state = Player.STATE_IDLE, counting = false))
        assertTrue(keepScreenOn(loading = false, playWhenReady = true, state = Player.STATE_READY, counting = false))
        assertTrue(keepScreenOn(loading = false, playWhenReady = true, state = Player.STATE_BUFFERING, counting = false))
    }

    @Test fun acesaNaContagemParaOProximo() {
        assertTrue(keepScreenOn(loading = false, playWhenReady = true, state = Player.STATE_ENDED, counting = true))
    }

    @Test fun podeApagarPausadoNoFimOuComErro() {
        assertFalse(keepScreenOn(loading = false, playWhenReady = false, state = Player.STATE_READY, counting = false))
        assertFalse(keepScreenOn(loading = false, playWhenReady = true, state = Player.STATE_ENDED, counting = false))
        assertFalse(keepScreenOn(loading = false, playWhenReady = true, state = Player.STATE_IDLE, counting = false))
    }
}

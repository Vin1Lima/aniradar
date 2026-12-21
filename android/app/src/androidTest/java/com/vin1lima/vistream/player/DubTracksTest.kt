package com.vin1lima.vistream.player

import android.app.Activity
import android.net.Uri
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Faixas escolhidas: idioma do áudio tocando e da legenda ligada (null = sem legenda). */
private data class Chosen(val audio: String?, val text: String?)

/**
 * dual.mkv: áudio japonês (padrão), áudio português e legenda em português (padrão), 3 s.
 * Com "Preferir dublado", o player começa no áudio em português e não liga a legenda.
 */
@UnstableApi
@RunWith(AndroidJUnit4::class)
class DubTracksTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext

    @After fun close() {
        PlayerBus.stop()
        SystemClock.sleep(1500)
    }

    @Test fun comAOpcaoComecaNoAudioEmPortuguesSemLegenda() {
        assertEquals(Chosen("pt", null), play(dub = true))
    }

    @Test fun semAOpcaoFicaOAudioPadraoComLegendaEmPortugues() {
        assertEquals(Chosen("ja", "pt"), play(dub = false))
    }

    /** O português existe mas não toca neste celular (DTS): toca o japonês, então a legenda fica. */
    @Test fun portuguesQueNaoTocaNaoTiraALegenda() {
        assertEquals(Chosen("ja", "pt"), play(dub = true, asset = "dual-dts.mkv"))
    }

    private fun play(dub: Boolean, asset: String = "dual.mkv"): Chosen {
        val file = File(context.cacheDir, asset)
        instrumentation.context.assets.open(asset).use { input -> file.outputStream().use { input.copyTo(it) } }
        PlayerBus.prepare(context, PlayerSession("Teste dois áudios"))
        PlayerBus.play(context, PlayOptions(url = Uri.fromFile(file).toString(), title = "Teste dois áudios", dub = dub))
        val player = waitForPlayer()
        // espera a escolha assentar (a legenda pode ser tirada logo depois de ver os áudios)
        var last: Chosen? = null
        var stableSince = 0L
        val deadline = SystemClock.uptimeMillis() + 20_000
        while (SystemClock.uptimeMillis() < deadline) {
            var now: Chosen? = null
            instrumentation.runOnMainSync { now = chosen(player) }
            if (now != last) {
                last = now
                stableSince = SystemClock.uptimeMillis()
            } else if (now?.audio != null && SystemClock.uptimeMillis() - stableSince > 1500) {
                return now!!
            }
            SystemClock.sleep(100)
        }
        return last ?: Chosen(null, null)
    }

    private fun chosen(player: ExoPlayer): Chosen {
        fun selected(type: Int) = player.currentTracks.groups
            .filter { it.type == type && it.isSelected }
            .flatMap { g -> (0 until g.length).filter { g.isTrackSelected(it) }.map { g.getTrackFormat(it).language } }
            .firstOrNull()
        return Chosen(selected(C.TRACK_TYPE_AUDIO), selected(C.TRACK_TYPE_TEXT))
    }

    private fun waitForPlayer(): ExoPlayer {
        val deadline = SystemClock.uptimeMillis() + 15_000
        while (SystemClock.uptimeMillis() < deadline) {
            var activity: Activity? = null
            instrumentation.runOnMainSync {
                activity = ActivityLifecycleMonitorRegistry.getInstance()
                    .getActivitiesInStage(Stage.RESUMED).firstOrNull { it is PlayerActivity }
            }
            val a = activity
            if (a != null) {
                val field = PlayerActivity::class.java.getDeclaredField("player").apply { isAccessible = true }
                return field.get(a) as ExoPlayer
            }
            SystemClock.sleep(200)
        }
        error("o player não abriu")
    }
}

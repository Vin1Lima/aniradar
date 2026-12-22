package com.vin1lima.vistream.player

import android.app.Activity
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import com.vin1lima.vistream.R
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * O painel "Áudio e legenda" com dual.mkv (áudio japonês padrão, áudio português, legenda em
 * português padrão): troca a faixa sem pausar, desliga a legenda, muda a velocidade e fecha.
 */
@UnstableApi
@RunWith(AndroidJUnit4::class)
class TracksPanelTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private lateinit var activity: PlayerActivity
    private lateinit var player: ExoPlayer

    @Before fun open() {
        val file = File(context.cacheDir, "dual.mkv")
        instrumentation.context.assets.open("dual.mkv").use { input -> file.outputStream().use { input.copyTo(it) } }
        PlayerBus.prepare(context, PlayerSession("Teste do painel"))
        PlayerBus.play(context, PlayOptions(url = Uri.fromFile(file).toString(), title = "Teste do painel"))
        activity = waitForActivity()
        player = PlayerActivity::class.java.getDeclaredField("player").apply { isAccessible = true }.get(activity) as ExoPlayer
        waitUntil("as faixas aparecerem") { selected(C.TRACK_TYPE_AUDIO) != null }
        // o vídeo tem 3 s: em loop, para continuar tocando durante o teste
        main { player.repeatMode = ExoPlayer.REPEAT_MODE_ALL }
    }

    @After fun close() {
        PlayerBus.stop()
        SystemClock.sleep(1500)
    }

    @Test fun trocaOAudioSemPausar() {
        openPanel()
        val row = row(R.id.player_tracks_audio, "Português")
        main { row.performClick() }
        waitUntil("o áudio virar português", 3_000) { selected(C.TRACK_TYPE_AUDIO) == "pt" }
        var playing = false
        main { playing = player.playWhenReady }
        assertTrue(playing)
        assertTrue(panelVisible())
    }

    @Test fun desligaALegenda() {
        openPanel()
        val row = row(R.id.player_tracks_text, "Desligada")
        main { row.performClick() }
        waitUntil("a legenda desligar") { selected(C.TRACK_TYPE_TEXT) == null }
    }

    @Test fun mudaAVelocidade() {
        openPanel()
        val row = row(R.id.player_tracks_speed, "1,5")
        main { row.performClick() }
        var speed = 0f
        main { speed = player.playbackParameters.speed }
        assertEquals(1.5f, speed)
    }

    @Test fun fechaComVoltar() {
        openPanel()
        main { activity.onBackPressedDispatcher.onBackPressed() }
        assertFalse(panelVisible())
        assertFalse(activity.isFinishing)
    }

    @Test fun semBotoesAntigos() {
        main { activity.findViewById<PlayerView>(R.id.player_view).showController() }
        SystemClock.sleep(500)
        for (id in listOf(androidx.media3.ui.R.id.exo_subtitle, androidx.media3.ui.R.id.exo_settings)) {
            var visible = false
            main { visible = activity.findViewById<View>(id)?.visibility == View.VISIBLE }
            assertFalse("botão antigo visível: ${context.resources.getResourceEntryName(id)}", visible)
        }
    }

    private fun openPanel() {
        main {
            activity.findViewById<PlayerView>(R.id.player_view).showController()
            activity.findViewById<View>(R.id.player_tracks_button).performClick()
        }
        assertTrue(panelVisible())
    }

    private fun panelVisible(): Boolean {
        var visible = false
        main { visible = activity.findViewById<View>(R.id.player_tracks_panel).visibility == View.VISIBLE }
        return visible
    }

    /** A linha da coluna [column] cujo texto contém [text]. */
    private fun row(column: Int, text: String): View {
        var found: View? = null
        main {
            val group = activity.findViewById<ViewGroup>(column)
            found = (0 until group.childCount).map { group.getChildAt(it) }
                .firstOrNull { it is TextView && it.text.toString().contains(text) }
        }
        assertNotNull("linha \"$text\" não encontrada", found)
        return found!!
    }

    private fun selected(type: Int): String? {
        var lang: String? = null
        main {
            lang = player.currentTracks.groups
                .filter { it.type == type && it.isSelected }
                .flatMap { g -> (0 until g.length).filter { g.isTrackSelected(it) }.map { g.getTrackFormat(it).language } }
                .firstOrNull()
        }
        return lang
    }

    private fun main(block: () -> Unit) = instrumentation.runOnMainSync(block)

    private fun waitUntil(what: String, timeoutMs: Long = 15_000, condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (!condition()) {
            check(SystemClock.uptimeMillis() < deadline) { "não aconteceu: $what" }
            SystemClock.sleep(100)
        }
    }

    private fun waitForActivity(): PlayerActivity {
        val deadline = SystemClock.uptimeMillis() + 15_000
        while (SystemClock.uptimeMillis() < deadline) {
            var activity: Activity? = null
            main {
                activity = ActivityLifecycleMonitorRegistry.getInstance()
                    .getActivitiesInStage(Stage.RESUMED).firstOrNull { it is PlayerActivity }
            }
            (activity as? PlayerActivity)?.let { return it }
            SystemClock.sleep(200)
        }
        error("o player não abriu")
    }
}

package com.vin1lima.vistream.player

import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.widget.TextView
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.extractor.metadata.Chapter
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import com.vin1lima.vistream.R
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** capitulos.mkv: 24 s, com os capítulos Intro (0 s), OP (5 s) e Parte A (15 s). */
@UnstableApi
@RunWith(AndroidJUnit4::class)
class SkipTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private lateinit var activity: PlayerActivity
    private lateinit var player: ExoPlayer
    private val events = PlayerBus.events

    private fun open(next: String? = null, auto: Boolean = false, parts: List<SkipPart> = emptyList()) {
        val file = File(context.cacheDir, "capitulos.mkv")
        instrumentation.context.assets.open("capitulos.mkv").use { input -> file.outputStream().use { input.copyTo(it) } }
        PlayerBus.prepare(context, PlayerSession(TITLE, next = next))
        PlayerBus.parts(SkipData(TITLE, parts, auto))
        PlayerBus.play(context, PlayOptions(url = Uri.fromFile(file).toString(), title = TITLE))
        activity = waitForActivity()
        player = PlayerActivity::class.java.getDeclaredField("player").apply { isAccessible = true }.get(activity) as ExoPlayer
        waitUntil("o vídeo tocar") { position() > 0 }
    }

    @After fun close() {
        PlayerBus.events = events
        PlayerBus.stop()
        SystemClock.sleep(1500)
    }

    @Test fun capitulosDoMkvChegam() {
        open()
        var titles = emptyList<String?>()
        main {
            titles = player.currentTracks.groups.flatMap { g -> (0 until g.length).map { g.getTrackFormat(it).metadata } }
                .filterNotNull()
                .map { m -> (0 until m.length()).mapNotNull { m.get(it) as? Chapter }.map { it.title?.value } }
                .firstOrNull { it.isNotEmpty() }
                .orEmpty()
        }
        assertEquals(listOf("Intro", "OP", "Parte A"), titles)
    }

    @Test fun botaoPulaAAbertura() {
        open()
        assertEquals(null, skipText())
        main { player.seekTo(6_000) }
        waitUntil("o botão aparecer", 4_000) { skipText() == "Pular abertura" }
        main { activity.findViewById<View>(R.id.player_skip).performClick() }
        waitUntil("passar da abertura", 3_000) { position() >= 15_000 }
        var playing = false
        main { playing = player.playWhenReady }
        assertTrue(playing)
        assertEquals(null, skipText())
    }

    @Test fun pulaSozinhoUmaVezEDeixaVoltar() {
        open(auto = true)
        main { player.seekTo(5_500) }
        waitUntil("pular sozinho", 4_000) { position() >= 15_000 && skipText() == "Ver a abertura" }
        main { activity.findViewById<View>(R.id.player_skip).performClick() }
        waitUntil("voltar para a abertura", 3_000) { position() in 5_000..9_000 }
        SystemClock.sleep(2_500)
        assertTrue(position() < 14_000)
        assertEquals("Pular abertura", skipText())
    }

    @Test fun proximoNosCreditosContaComoVisto() {
        val seen = mutableListOf<Pair<Double, Double?>>()
        var next = 0
        open(next = "Ep 2", parts = listOf(SkipPart(SkipKind.CREDITS, 15.0, null, 24.0)))
        PlayerBus.events = object : PlayerEvents {
            override fun started() = Unit
            override fun closed() = Unit
            override fun error(message: String) = Unit
            override fun next() { next++ }
            override fun progress(key: String, time: Double, duration: Double?) { seen += time to duration }
        }
        main { player.seekTo(16_000) }
        waitUntil("o aviso do próximo", 4_000) { visible(R.id.player_upnext) && position() >= 16_000 }
        assertEquals(null, skipText())
        main { activity.findViewById<View>(R.id.player_upnext_watch).performClick() }
        assertEquals(1, next)
        assertEquals(seen.last().second!!, seen.last().first, 0.001)
        // o vídeo sai da tela: a última gravação não desfaz o visto
        PlayerBus.stop()
        SystemClock.sleep(500)
        assertEquals(seen.last().second!!, seen.last().first, 0.001)
    }

    private fun visible(id: Int): Boolean {
        var v = false
        main { v = activity.findViewById<View>(id).visibility == View.VISIBLE }
        return v
    }

    private fun skipText(): String? {
        var text: String? = null
        main { text = activity.findViewById<TextView>(R.id.player_skip).takeIf { it.visibility == View.VISIBLE }?.text?.toString() }
        return text
    }

    private fun position(): Long {
        var p = 0L
        main { p = player.currentPosition }
        return p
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
        var found: PlayerActivity? = null
        waitUntil("o player abrir") {
            main {
                found = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<PlayerActivity>().firstOrNull()
            }
            found != null
        }
        return found!!
    }

    private companion object {
        const val TITLE = "Teste de pular"
    }
}

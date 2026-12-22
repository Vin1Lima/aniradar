package com.vin1lima.vistream.player

import android.app.Activity
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import com.vin1lima.vistream.R
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** O player com o app no fundo, a tela acesa só quando precisa e a troca de versão depois de um erro. */
@UnstableApi
@RunWith(AndroidJUnit4::class)
class PlayerLifecycleTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private lateinit var activity: PlayerActivity
    private lateinit var player: ExoPlayer
    private lateinit var video: PlayOptions

    @Before fun open() {
        val file = File(context.cacheDir, "dual.mkv")
        instrumentation.context.assets.open("dual.mkv").use { input -> file.outputStream().use { input.copyTo(it) } }
        video = PlayOptions(url = Uri.fromFile(file).toString(), title = "Ep 1")
        PlayerBus.prepare(context, PlayerSession("Ep 1", next = "Ep 2"))
        activity = waitForActivity()
        player = PlayerActivity::class.java.getDeclaredField("player").apply { isAccessible = true }.get(activity) as ExoPlayer
    }

    @After fun close() {
        PlayerBus.stop()
        SystemClock.sleep(1500)
    }

    @Test fun avisaOSistemaQueTocaVideo() {
        var usage = 0
        var content = 0
        main {
            usage = player.audioAttributes.usage
            content = player.audioAttributes.contentType
        }
        assertEquals(C.USAGE_MEDIA, usage)
        assertEquals(C.AUDIO_CONTENT_TYPE_MOVIE, content)
    }

    @Test fun videoQueFicaProntoNoFundoEsperaVoltar() {
        toBackground()
        PlayerBus.play(context, video)
        SystemClock.sleep(1500)
        assertFalse("tocou com o app no fundo", read { player.playWhenReady })
        toFront()
        waitUntil("tocar ao voltar") { read { player.isPlaying } }
    }

    @Test fun contagemDoProximoParaNoFundo() {
        PlayerBus.play(context, video)
        waitUntil("o vídeo acabar", 20_000) { visible(R.id.player_end) }
        toBackground()
        val before = read { activity.findViewById<TextView>(R.id.player_end_detail).text.toString() }
        SystemClock.sleep(3500)
        assertEquals(before, read { activity.findViewById<TextView>(R.id.player_end_detail).text.toString() })
        toFront()
    }

    @Test fun telaApagaComOVideoPausado() {
        PlayerBus.play(context, video)
        waitUntil("tocar") { read { player.isPlaying } }
        assertTrue(screenOn())
        main { player.pause() }
        waitUntil("liberar a tela") { !screenOn() }
        main { player.play() }
        waitUntil("segurar a tela de novo") { screenOn() }
    }

    @Test fun outraVersaoTiraOErroDaAnterior() {
        PlayerBus.play(context, PlayOptions(url = Uri.fromFile(File(context.cacheDir, "nao-existe.mkv")).toString(), title = "Ep 1"))
        waitUntil("o erro aparecer") { visible(R.id.player_error) }
        PlayerBus.prepare(context, PlayerSession("Ep 1", notice = "Tentando a próxima"))
        waitUntil("o erro sair") { !visible(R.id.player_error) }
        assertTrue(visible(R.id.player_status))
    }

    private fun toBackground() {
        main { activity.moveTaskToBack(true) }
        waitUntil("ir para o fundo") { stage() == Stage.STOPPED }
    }

    private fun toFront() {
        PlayerBus.show(context)
        waitUntil("voltar") { stage() == Stage.RESUMED }
    }

    private fun stage(): Stage = read { ActivityLifecycleMonitorRegistry.getInstance().getLifecycleStageOf(activity) }

    private fun screenOn() =
        read { activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0 }

    private fun visible(id: Int) = read { activity.findViewById<View>(id).visibility == View.VISIBLE }

    private fun main(block: () -> Unit) = instrumentation.runOnMainSync(block)

    private fun <T : Any> read(block: () -> T): T {
        lateinit var value: T
        main { value = block() }
        return value
    }

    private fun waitUntil(what: String, timeoutMs: Long = 15_000, condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (!condition()) {
            check(SystemClock.uptimeMillis() < deadline) { "não aconteceu: $what" }
            SystemClock.sleep(100)
        }
    }

    private fun waitForActivity(): PlayerActivity {
        var found: Activity? = null
        waitUntil("o player abrir") {
            main {
                found = ActivityLifecycleMonitorRegistry.getInstance()
                    .getActivitiesInStage(Stage.RESUMED).firstOrNull { it is PlayerActivity }
            }
            found != null
        }
        return found as PlayerActivity
    }
}

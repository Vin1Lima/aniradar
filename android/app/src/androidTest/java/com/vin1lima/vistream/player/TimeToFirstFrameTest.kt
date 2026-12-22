package com.vin1lima.vistream.player

import android.app.Activity
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import com.vin1lima.vistream.helper.APP_ORIGIN
import com.vin1lima.vistream.helper.HelperRuntime
import org.json.JSONObject
import org.junit.After
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.net.HttpURLConnection
import java.net.URL

/**
 * Mede quanto o torrent leva para tocar: do pedido até os metadados e até a primeira imagem.
 * Usa a internet e só roda quando pedido (`-e measure true`), um processo novo por medição.
 * O magnet tem só o hash do Sintel (como um link de RSS sem tracker).
 */
@UnstableApi
@RunWith(AndroidJUnit4::class)
class TimeToFirstFrameTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext

    @After fun close() {
        PlayerBus.stop()
        SystemClock.sleep(1500)
    }

    @Test fun mede() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("measure") == "true")
        MobileData.gate(context).answer(allow = true, remember = false)
        val base = HelperRuntime.url(context)
        val begin = SystemClock.elapsedRealtime()
        val hash = JSONObject(request("$base/torrents", JSONObject().put("magnet", MAGNET).toString())).getString("infoHash")

        var video: JSONObject? = null
        while (video == null) {
            check(SystemClock.elapsedRealtime() - begin < LIMIT_MS) { "os metadados não chegaram em 5 min" }
            val info = JSONObject(request("$base/torrents/$hash", null))
            if (info.optBoolean("ready")) {
                val files = info.getJSONArray("files")
                video = (0 until files.length()).map { files.getJSONObject(it) }
                    .filter { it.getBoolean("isVideo") }.maxByOrNull { it.getLong("length") }
                check(video != null) { "o torrent não tem vídeo" }
            } else {
                SystemClock.sleep(200)
            }
        }
        val metadata = SystemClock.elapsedRealtime() - begin

        var firstFrame = 0L
        PlayerBus.prepare(context, PlayerSession("Sintel"))
        PlayerBus.play(context, PlayOptions(url = "$base/stream/$hash/${video.getInt("index")}", title = "Sintel"))
        val player = waitForPlayer()
        instrumentation.runOnMainSync {
            player.addListener(object : Player.Listener {
                override fun onRenderedFirstFrame() {
                    if (firstFrame == 0L) firstFrame = SystemClock.elapsedRealtime() - begin
                }
            })
        }
        while (firstFrame == 0L) {
            check(SystemClock.elapsedRealtime() - begin < 2 * LIMIT_MS) { "a primeira imagem não apareceu" }
            SystemClock.sleep(100)
        }
        val line = "metadados=$metadata primeiraImagem=$firstFrame"
        Log.i("ViStream/tempo", line)
        instrumentation.sendStatus(0, Bundle().apply { putString("tempo", line) })
        runCatching { request("$base/torrents/$hash", null, method = "DELETE") }
    }

    private fun request(url: String, body: String?, method: String = if (body == null) "GET" else "POST"): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.setRequestProperty("Origin", APP_ORIGIN)
        c.connectTimeout = 15_000
        c.readTimeout = 60_000
        if (body != null) {
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(body.toByteArray()) }
        }
        try {
            return c.inputStream.bufferedReader().readText()
        } finally {
            c.disconnect()
        }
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

    companion object {
        private const val MAGNET = "magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10"
        private const val LIMIT_MS = 5 * 60_000L
    }
}

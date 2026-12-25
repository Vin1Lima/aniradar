package com.vin1lima.vistream.player

import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.vin1lima.vistream.helper.Engine
import com.vin1lima.vistream.helper.HelperServer
import com.vin1lima.vistream.helper.OpenFile
import com.vin1lima.vistream.helper.TorrentInput
import com.vin1lima.vistream.helper.TorrentStatusInfo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private const val HASH = "0123456789abcdef0123456789abcdef01234567"

/** Torrent lento: cada trecho pedido leva [delayMs] para chegar (peça que ainda não baixou). */
private class SlowEngine(private val delayMs: Long) : Engine {
    override fun add(input: TorrentInput) = HASH
    override fun info(hash: String): TorrentStatusInfo? = null
    override fun open(hash: String, index: Int): OpenFile = object : OpenFile {
        override val name = "video.mp4"
        override val length = 4096L
        override fun stream(start: Long, end: Long): InputStream {
            Thread.sleep(delayMs)
            return ByteArrayInputStream(ByteArray((end - start + 1).toInt()))
        }
    }
    override fun remove(hash: String) {}
    override fun pause() {}
    override fun resume() {}
    override fun destroy() {}
}

@UnstableApi
@RunWith(AndroidJUnit4::class)
class LoadingTest {
    // [RF 2] o trecho do torrent demora mais que os 8 s padrão do player: ele tem de esperar, não dar erro de rede
    @Test fun trechoLentoDoTorrentNaoViraErroDeRede() {
        val server = HelperServer(SlowEngine(20_000), fetch = { _, _, _ -> ByteArray(0) }, version = "teste").apply { start() }
        val url = "http://127.0.0.1:${server.listeningPort}/stream/$HASH/0"
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val failed = CountDownLatch(1)
        var error: PlaybackException? = null
        lateinit var player: ExoPlayer
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            player = ExoPlayer.Builder(context).build()
            player.addListener(object : Player.Listener {
                override fun onPlayerError(e: PlaybackException) {
                    error = e
                    failed.countDown()
                }
            })
            player.setMediaSource(Loading.mediaSourceFactory(context, PlayOptions(url, "t")).createMediaSource(MediaItem.fromUri(url)))
            player.prepare()
        }
        try {
            failed.await(120, TimeUnit.SECONDS)
            // os bytes de mentira chegam depois de 20 s e não são um vídeo: o erro certo é de formato, não de rede
            assertNotNull("o player nem recebeu os dados", error)
            assertEquals(error!!.errorCodeName, PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED, error!!.errorCode)
        } finally {
            InstrumentationRegistry.getInstrumentation().runOnMainSync { player.release() }
            server.stop()
        }
    }
}

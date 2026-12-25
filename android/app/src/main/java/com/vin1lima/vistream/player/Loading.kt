package com.vin1lima.vistream.player

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import com.vin1lima.vistream.helper.ExtensionVideos

/**
 * Como o player busca o vídeo. Do ajudante do celular (torrent) um trecho pode levar minutos para
 * chegar — a peça ainda está baixando, e o ajudante espera por ela até 10 min —, então o player
 * espera também, como o mpv no PC, em vez de desistir com "a conexão caiu" depois de 8 s.
 */
@OptIn(UnstableApi::class)
object Loading {
    private const val HELPER_READ_TIMEOUT_MS = 10 * 60_000
    private const val HELPER_CONNECT_TIMEOUT_MS = 15_000
    private const val HELPER_RETRIES = 20

    /** Quanto vídeo o player junta: começa com pouco (1,5 s) e guarda mais enquanto toca. */
    data class Buffer(val minMs: Int, val maxMs: Int, val playMs: Int, val rebufferMs: Int)

    val BUFFER = Buffer(minMs = 15_000, maxMs = 60_000, playMs = 1_500, rebufferMs = 3_000)

    fun loadControl(): DefaultLoadControl =
        DefaultLoadControl.Builder()
            .setBufferDurationsMs(BUFFER.minMs, BUFFER.maxMs, BUFFER.playMs, BUFFER.rebufferMs)
            .build()

    fun isHelperUrl(url: String): Boolean = url.startsWith("http://127.0.0.1:")

    /**
     * Muitos add-ons dão um link https que leva a um servidor http. O Media3 recusa essa troca por padrão
     * ("Response code: 302") e o vídeo bom parecia quebrado; o mpv do PC aceita.
     */
    private fun webSource(context: Context, ua: String? = null, referer: String? = null): DefaultDataSource.Factory {
        val http = DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true)
        ua?.let(http::setUserAgent)
        referer?.let { http.setDefaultRequestProperties(mapOf("Referer" to it)) }
        return DefaultDataSource.Factory(context, http)
    }

    fun mediaSourceFactory(context: Context, opts: PlayOptions): MediaSource.Factory {
        val url = opts.url
        ExtensionVideos.find(url)?.let { video ->
            // tudo que o vídeo pede (a lista e os pedaços) vai com os cabeçalhos que o site exige
            val sources = ResolvingDataSource.Factory(webSource(context)) { spec ->
                val real = if (ExtensionVideos.find(spec.uri.toString()) === video) spec.withUri(Uri.parse(video.url)) else spec
                real.withAdditionalHeaders(video.headers)
            }
            return DefaultMediaSourceFactory(sources)
        }
        if (!isHelperUrl(url)) return DefaultMediaSourceFactory(webSource(context, opts.ua, opts.referer))
        val http = DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(HELPER_CONNECT_TIMEOUT_MS)
            .setReadTimeoutMs(HELPER_READ_TIMEOUT_MS)
        return DefaultMediaSourceFactory(DefaultDataSource.Factory(context, http))
            .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(HELPER_RETRIES))
    }
}

package com.vin1lima.vistream

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.vin1lima.vistream.helper.HelperRuntime
import com.vin1lima.vistream.player.PlayOptions
import com.vin1lima.vistream.player.PlayerBus
import com.vin1lima.vistream.player.PlayerEvents
import com.vin1lima.vistream.player.PlayerSession
import com.vin1lima.vistream.player.SkipData
import com.vin1lima.vistream.player.SubStyle
import com.vin1lima.vistream.player.headerText
import com.vin1lima.vistream.player.isWebUrl
import com.vin1lima.vistream.player.skipPart
import com.vin1lima.vistream.player.subStyle
import com.vin1lima.vistream.update.ExtensionsApp
import com.vin1lima.vistream.update.Updater
import org.json.JSONObject

/**
 * A ponte da página com o celular (src/lib/android.ts): o ajudante de torrent, o player nativo e
 * a atualização. A página a vê como a ponte do app de desktop (window.aniradar).
 */
@CapacitorPlugin(name = "ViStream")
class ViStreamPlugin : Plugin() {
    private lateinit var updater: Updater
    private lateinit var extensions: ExtensionsApp

    override fun load() {
        updater = Updater(context) { notifyListeners("update", it) }
        extensions = ExtensionsApp(context.applicationContext) { notifyListeners("extensions", it) }
        PlayerBus.events = object : PlayerEvents {
            override fun started() = mpv("started")

            override fun closed() = mpv("closed")

            override fun error(message: String) = notifyListeners("mpv", JSObject().put("type", "error").put("message", message))

            override fun next() = mpv("next")

            override fun progress(key: String, time: Double, duration: Double?) = notifyListeners(
                "progress",
                JSObject().put("key", key).put("time", time).put("duration", duration ?: JSONObject.NULL),
            )
        }
        updater.check()
    }

    private fun mpv(type: String) = notifyListeners("mpv", JSObject().put("type", type))

    @PluginMethod
    fun helperUrl(call: PluginCall) {
        try {
            call.resolve(JSObject().put("url", HelperRuntime.url(context)))
        } catch (e: Exception) {
            call.reject("Não consegui ligar o ajudante de torrent: ${e.message}")
        }
    }

    @PluginMethod
    fun prepare(call: PluginCall) {
        PlayerBus.prepare(
            context,
            PlayerSession(
                title = call.getString("title") ?: "",
                detail = call.getString("detail"),
                notice = call.getString("notice"),
                next = call.getString("next"),
                searching = call.getBoolean("searching", false) ?: false,
                resumeKey = call.getString("resumeKey"),
            ),
        )
        call.resolve()
    }

    @PluginMethod
    fun play(call: PluginCall) {
        val url = call.getString("url")
        if (url.isNullOrEmpty()) return call.reject("Sem endereço do vídeo.")
        if (!isWebUrl(url)) return call.reject("Este endereço de vídeo não é válido.")
        val subs = runCatching { call.getArray("subFiles")?.toList<String>() }.getOrNull().orEmpty().filter(::isWebUrl)
        PlayerBus.play(
            context,
            PlayOptions(
                url = url,
                title = call.getString("title") ?: "",
                subFiles = subs,
                resumeKey = call.getString("resumeKey"),
                start = call.getDouble("start"),
                dub = call.getBoolean("dub") ?: false,
                sub = call.getObject("sub")?.let {
                    subStyle(
                        it.getString("size"),
                        it.getString("color"),
                        it.getString("back"),
                        raised = it.optBoolean("raised"),
                        force = it.optBoolean("force"),
                    )
                } ?: SubStyle(),
                ua = headerText(call.getString("ua")),
                referer = call.getString("referer")?.takeIf { isWebUrl(it) && headerText(it) != null },
                hls = call.getBoolean("hls") ?: false,
            ),
        )
        call.resolve()
    }

    @PluginMethod
    fun parts(call: PluginCall) {
        val list = call.getArray("parts")
        val parts = (0 until minOf(list?.length() ?: 0, MAX_PARTS)).mapNotNull { i ->
            val p = list?.optJSONObject(i) ?: return@mapNotNull null
            // sem fim (null) vai até o fim do vídeo; fim que não é número não serve
            val end = if (p.isNull("end")) null else p.optDouble("end")
            skipPart(p.optString("kind"), p.optDouble("start"), end, p.optDouble("length"), p.optBoolean("scene"))
        }
        PlayerBus.parts(SkipData(call.getString("title") ?: "", parts, call.getBoolean("auto") ?: false))
        call.resolve()
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        PlayerBus.stop()
        call.resolve()
    }

    @PluginMethod
    fun show(call: PluginCall) {
        PlayerBus.show(context)
        call.resolve()
    }

    @PluginMethod
    fun updateState(call: PluginCall) = call.resolve(updater.state())

    @PluginMethod
    fun updateCheck(call: PluginCall) = call.resolve(updater.check())

    @PluginMethod
    fun updateDownload(call: PluginCall) = call.resolve(JSObject().put("ok", updater.download()))

    @PluginMethod
    fun updateInstall(call: PluginCall) = call.resolve(JSObject().put("ok", updater.install()))

    @PluginMethod
    fun extensionsState(call: PluginCall) = call.resolve(extensions.state())

    @PluginMethod
    fun extensionsInstall(call: PluginCall) = call.resolve(JSObject().put("ok", extensions.install()))

    override fun handleOnResume() {
        super.handleOnResume()
        updater.resume()
        extensions.resume()
    }

    override fun handleOnDestroy() {
        extensions.close()
        super.handleOnDestroy()
    }

    private companion object {
        const val MAX_PARTS = 20
    }
}

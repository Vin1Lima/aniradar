package com.vin1lima.vistream

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity
import com.vin1lima.vistream.helper.HelperRuntime

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ViStreamPlugin::class.java)
        super.onCreate(savedInstanceState)
        HelperRuntime.screenOpened()
        enableEdgeToEdge()
        // liga o ajudante já na abertura (fora da tela): a rede do torrent esquenta enquanto se escolhe o episódio
        val app = applicationContext
        Thread { runCatching { HelperRuntime.url(app) } }.start()
    }

    /** Saiu do app (voltar na primeira tela): encerra o torrent e apaga os arquivos baixados. */
    override fun onDestroy() {
        HelperRuntime.screenClosed(this, isFinishing)
        super.onDestroy()
    }
}

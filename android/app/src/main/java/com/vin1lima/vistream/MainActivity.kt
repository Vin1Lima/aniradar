package com.vin1lima.vistream

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity
import com.vin1lima.vistream.helper.HelperRuntime

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ViStreamPlugin::class.java)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
    }

    /** Saiu do app (voltar na primeira tela): encerra o torrent e apaga os arquivos baixados. */
    override fun onDestroy() {
        if (isFinishing) HelperRuntime.shutdown(this)
        super.onDestroy()
    }
}

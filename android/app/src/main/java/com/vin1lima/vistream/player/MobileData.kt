package com.vin1lima.vistream.player

import android.content.Context
import android.net.ConnectivityManager

/** A pergunta dos dados móveis do app (uma só para o ajudante e para o player). */
object MobileData {
    private const val PREFS = "vistream"
    private const val KEY_REMEMBER = "mobile_data_ok"

    @Volatile private var gate: MobileDataGate? = null

    fun gate(context: Context): MobileDataGate =
        gate ?: synchronized(this) { gate ?: create(context.applicationContext).also { gate = it } }

    private fun create(app: Context): MobileDataGate {
        val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return MobileDataGate(
            metered = { app.getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered ?: false },
            remembered = { prefs.getBoolean(KEY_REMEMBER, false) },
            saveRemember = { prefs.edit().putBoolean(KEY_REMEMBER, true).apply() },
            onAsk = { PlayerBus.askMobileData(app) },
        )
    }
}

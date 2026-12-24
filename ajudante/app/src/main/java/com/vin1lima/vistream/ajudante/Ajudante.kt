package com.vin1lima.vistream.ajudante

import android.app.Application
import eu.kanade.tachiyomi.network.JavaScriptEngine
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.serialization.json.Json
import uy.kohesive.injekt.Injekt
import uy.kohesive.injekt.api.addSingleton
import uy.kohesive.injekt.api.addSingletonFactory

/** Deixa prontas as peças que as extensões pedem ao app onde rodam. */
class Ajudante : Application() {
    override fun onCreate() {
        super.onCreate()
        // roda depois do onCreate dos providers, mas antes de qualquer pedido do ViStream
        Injekt.addSingleton<Application>(this)
        Injekt.addSingletonFactory { NetworkHelper(this) }
        Injekt.addSingletonFactory { JavaScriptEngine(this) }
        Injekt.addSingletonFactory {
            Json {
                ignoreUnknownKeys = true
                explicitNulls = false
            }
        }
    }
}

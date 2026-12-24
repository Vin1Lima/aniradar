package com.vin1lima.vistream.ajudante

import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri
import android.os.Bundle

/** A porta do ajudante. Só responde ao ViStream: a permissão é de assinatura. */
class ExtensoesProvider : ContentProvider() {
    private val finder by lazy { context!!.let { c -> Buscador(Carregador(c)::sources) } }

    override fun onCreate() = true

    override fun call(method: String, arg: String?, extras: Bundle?): Bundle? {
        // o Android não confere a permissão no call(): conferir aqui
        context!!.enforceCallingPermission("com.vin1lima.vistream.ajudante.PEDIR", "Só o ViStream pode pedir vídeos.")
        if (method != "streams" || arg == null) return null
        return Bundle().apply { putString("streams", finder.streams(arg).toString()) }
    }

    override fun query(u: Uri, p: Array<String>?, s: String?, a: Array<String>?, o: String?) = null
    override fun getType(uri: Uri) = null
    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun delete(uri: Uri, s: String?, a: Array<String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<String>?) = 0
}

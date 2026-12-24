package com.vin1lima.vistream.update

import org.junit.Assert.assertEquals
import org.junit.Test

class ExtensionsAppTest {
    @Test fun semOAppPedeParaInstalar() = assertEquals("missing", extensionsStatus(35, null, 2))

    @Test fun maisVelhoPedeParaAtualizar() = assertEquals("outdated", extensionsStatus(35, 1, 2))

    @Test fun igualOuMaisNovoServe() {
        assertEquals("ready", extensionsStatus(27, 2, 2))
        assertEquals("ready", extensionsStatus(35, 3, 2))
    }

    @Test fun androidAntigoNaoRodaAsExtensoes() = assertEquals("unsupported", extensionsStatus(26, null, 2))

    @Test fun vemDaMesmaReleaseDoViStream() =
        assertEquals("https://github.com/Vin1Lima/aniradar/releases/download/v0.10.0/ViStream-Extensoes-0.10.0.apk", extensionsUrl("0.10.0"))

    /** O ViStream antigo procura o .apk dele pelo nome: o do ajudante, na mesma release, não pode servir. */
    @Test fun oAtualizadorNaoConfundeOsDois() {
        val helper = "ViStream-Extensoes-0.10.0.apk" to extensionsUrl("0.10.0")
        val app = "ViStream-0.10.0.apk" to "${RELEASES}v0.10.0/ViStream-0.10.0.apk"
        assertEquals(app.second, apkUrl(listOf(helper, app), "0.10.0"))
    }
}

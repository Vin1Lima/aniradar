package com.vin1lima.vistream.helper

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class StateStoreTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun store() = StateStore(File(tmp.root, "torrent-state.bin"))

    @Test fun semArquivoDevolveNull() {
        assertNull(store().read())
    }

    @Test fun guardaELe() {
        store().write(byteArrayOf(1, 2, 3))
        assertArrayEquals(byteArrayOf(1, 2, 3), store().read())
    }

    @Test fun estadoEstragadoComecaSemEle() {
        File(tmp.root, "torrent-state.bin").writeBytes(ByteArray(0))
        assertNull(store().read())
    }

    @Test fun escritaNaoDeixaTemporario() {
        store().write(byteArrayOf(9))
        assertFalse(File(tmp.root, "torrent-state.bin.tmp").exists())
    }
}

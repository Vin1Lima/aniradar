package com.vin1lima.vistream.helper

import org.junit.Assert.assertEquals
import org.junit.Test

class RangeTest {
    @Test fun semCabecalhoEntregaTudo() = assertEquals(RangeResult.Full, parseRange(null, 1000))

    @Test fun doInicioAteOFim() = assertEquals(RangeResult.Partial(0, 999), parseRange("bytes=0-", 1000))

    @Test fun trechoNoMeio() = assertEquals(RangeResult.Partial(100, 199), parseRange("bytes=100-199", 1000))

    @Test fun ultimosBytes() = assertEquals(RangeResult.Partial(500, 999), parseRange("bytes=-500", 1000))

    @Test fun fimAlemDoTamanhoEhCortado() = assertEquals(RangeResult.Partial(900, 999), parseRange("bytes=900-5000", 1000))

    @Test fun cabecalhoInvalidoEntregaTudo() = assertEquals(RangeResult.Full, parseRange("linhas=0-10", 1000))

    @Test fun inicioDepoisDoFimDoArquivo() = assertEquals(RangeResult.Unsatisfiable, parseRange("bytes=1000-", 1000))
}

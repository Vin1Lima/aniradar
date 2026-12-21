package com.vin1lima.vistream.player

import androidx.media3.common.C
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FormatsTest {
    private fun video(ok: Boolean) = TrackSupport(C.TRACK_TYPE_VIDEO, ok)
    private fun audio(ok: Boolean) = TrackSupport(C.TRACK_TYPE_AUDIO, ok)
    private fun text(ok: Boolean) = TrackSupport(C.TRACK_TYPE_TEXT, ok)

    @Test fun tudoTocavel() = assertNull(unplayable(listOf(video(true), audio(true))))

    // ex.: HEVC 10 bits num celular simples: o Media3 descarta a imagem em silêncio e só toca o som
    @Test fun imagemQueOCelularNaoToca() =
        assertEquals("Este celular não consegue tocar o formato deste vídeo. Escolha outra versão.", unplayable(listOf(video(false), audio(true))))

    // ex.: som DTS: o vídeo tocaria mudo
    @Test fun somQueOCelularNaoToca() =
        assertEquals("Este celular não consegue tocar o som deste vídeo. Escolha outra versão.", unplayable(listOf(video(true), audio(false))))

    // basta um áudio tocável (ex.: japonês em AAC e inglês em DTS)
    @Test fun umAudioTocavelBasta() = assertNull(unplayable(listOf(video(true), audio(false), audio(true))))

    // legenda que não abre não impede o vídeo
    @Test fun legendaNaoConta() = assertNull(unplayable(listOf(video(true), audio(true), text(false))))

    // arquivo só de som (sem imagem): toca
    @Test fun soSom() = assertNull(unplayable(listOf(audio(true))))

    @Test fun semFaixasAinda() = assertNull(unplayable(emptyList()))
}

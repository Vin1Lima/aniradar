package com.vin1lima.vistream.player

import androidx.media3.common.PlaybackException
import org.junit.Assert.assertEquals
import org.junit.Test

class ErrorMessageTest {
    private val generic = "Não deu para tocar este vídeo."

    @Test fun linkQueExpirouOuFoiRemovido() {
        val gone = "O link deste vídeo expirou ou foi removido. Escolha outra versão."
        assertEquals(gone, errorMessage(PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS))
        assertEquals(gone, errorMessage(PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND))
    }

    @Test fun conexaoQueCaiuOuNaoRespondeu() {
        assertEquals("A conexão com o vídeo caiu.", errorMessage(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED))
        assertEquals("A conexão com o vídeo caiu.", errorMessage(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT))
    }

    @Test fun linkQueNaoEntregouUmVideo() {
        val notVideo = "Este link não entregou um vídeo. Escolha outra versão."
        for (code in listOf(
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
            PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED,
            PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED,
            PlaybackException.ERROR_CODE_IO_INVALID_HTTP_CONTENT_TYPE,
        )) assertEquals("código $code", notVideo, errorMessage(code))
    }

    @Test fun formatoQueOCelularNaoToca() {
        val format = "Este celular não consegue tocar o formato deste vídeo. Escolha outra versão."
        for (code in listOf(
            PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
            PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
        )) assertEquals("código $code", format, errorMessage(code))
    }

    @Test fun somQueOCelularNaoToca() {
        assertEquals(
            "Este celular não consegue tocar o som deste vídeo. Escolha outra versão.",
            errorMessage(PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED),
        )
    }

    /** o texto do Media3 ("Source error", "MediaCodecVideoRenderer error…") nunca chega à pessoa */
    @Test fun oRestoViraOAvisoGeralEmPortugues() {
        for (code in listOf(
            PlaybackException.ERROR_CODE_UNSPECIFIED,
            PlaybackException.ERROR_CODE_IO_UNSPECIFIED,
            PlaybackException.ERROR_CODE_REMOTE_ERROR,
            PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW,
            -1,
        )) assertEquals("código $code", generic, errorMessage(code))
    }
}

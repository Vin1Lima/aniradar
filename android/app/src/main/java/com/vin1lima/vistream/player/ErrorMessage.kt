package com.vin1lima.vistream.player

import androidx.media3.common.PlaybackException

/**
 * O que dizer quando o vídeo para com erro. O texto do Media3 vem em inglês e não diz nada a quem
 * assiste ("Source error", "MediaCodecVideoRenderer error…"): o código do erro vira um aviso curto,
 * e o que não tem aviso próprio cai no geral — nunca o texto cru.
 */
fun errorMessage(code: Int): String = when (code) {
    PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
    PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND ->
        "O link deste vídeo expirou ou foi removido. Escolha outra versão."
    PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
    PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
        "A conexão com o vídeo caiu."
    // o servidor respondeu, mas com uma página ou um arquivo que não é vídeo
    PlaybackException.ERROR_CODE_IO_INVALID_HTTP_CONTENT_TYPE,
    PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
    PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
    PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED,
    PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED ->
        "Este link não entregou um vídeo. Escolha outra versão."
    PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
    PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
    PlaybackException.ERROR_CODE_DECODING_FAILED,
    PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
    PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES ->
        "Este celular não consegue tocar o formato deste vídeo. Escolha outra versão."
    PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED ->
        "Este celular não consegue tocar o som deste vídeo. Escolha outra versão."
    else -> "Não deu para tocar este vídeo."
}

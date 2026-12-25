package com.vin1lima.vistream.player

/**
 * Os controles do Media3 (pausa, ±10 s, barra de tempo) só valem com o vídeo na tela. Com um cartão
 * do app na frente (carregando, fim do episódio ou erro) eles apareciam por cima do cartão e seguiam
 * valendo por baixo dele: dava para tocar o vídeo com o erro na frente. [leaving]: a pessoa pediu o
 * próximo episódio e o cartão da busca ainda vai chegar.
 */
fun controlsAllowed(loading: Boolean, ended: Boolean, failed: Boolean, leaving: Boolean): Boolean =
    !(loading || ended || failed || leaving)

/**
 * O primeiro quadro avisa a página que o vídeo começou: uma vez só, e nunca pelo episódio que a pessoa
 * já deixou ([leaving]) — a página ainda procura o próximo e tomaria o aviso como o começo dele.
 */
fun reportsStart(started: Boolean, leaving: Boolean): Boolean = !started && !leaving

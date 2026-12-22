package com.vin1lima.vistream.player

/** Aparência da legenda escolhida em Minha conta (SubStyle de src/lib/subStyle.ts). Cores em ARGB; null: a de sempre. */
data class SubStyle(
    val size: Float = 1f,
    val color: Int? = null,
    val back: Int? = null,
    val raised: Boolean = false,
    /** vale também nas legendas com estilo próprio (ASS) */
    val force: Boolean = false,
) {
    /** alguma cor foi escolhida: sem isso vale a aparência de legenda do Android */
    val painted get() = color != null || back != null
}

/** Valor que não existe vira o padrão. */
fun subStyle(size: String?, color: String?, back: String?, raised: Boolean, force: Boolean) = SubStyle(
    size = when (size) {
        "small" -> 0.8f
        "large" -> 1.3f
        "huge" -> 1.6f
        else -> 1f
    },
    color = if (color == "yellow") 0xFFFFE94A.toInt() else null,
    back = when (back) {
        "shade" -> 0x99000000.toInt()
        "solid" -> 0xFF000000.toInt()
        else -> null
    },
    raised = raised,
    force = force,
)

/** Distância da borda de baixo com "Mais alta", em parte da altura da tela. */
const val RAISED_PADDING = 0.16f
private const val RAISED_LINE = 0.84f

/**
 * A legenda ASS traz a própria altura, e o ajuste da tela não vale nela: a fala presa embaixo sobe
 * para a mesma altura das outras. Letreiro posicionado em outro lugar fica onde está.
 */
fun raisedLine(line: Float, fromBottom: Boolean): Float =
    if (fromBottom && line in RAISED_LINE..1f) RAISED_LINE else line

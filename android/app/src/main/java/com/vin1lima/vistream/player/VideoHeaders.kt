package com.vin1lima.vistream.player

private val HEADER_TEXT = Regex("[\\x20-\\x7e]{1,200}")

/** Texto que vai num cabeçalho (como o app se apresenta): só letras comuns, sem quebra de linha. Como no PC. */
fun headerText(value: String?): String? = value?.takeIf(HEADER_TEXT::matches)

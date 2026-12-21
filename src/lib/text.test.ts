import { describe, expect, it } from 'vitest'
import { cleanDescription, displayTitle } from './text'

describe('cleanDescription', () => {
  it('troca <br> por quebra de linha e remove tags', () => {
    expect(cleanDescription('A<br><br>B <i>c</i> &amp; d')).toBe('A\n\nB c & d')
  })
  it('junta quebras de linha repetidas num parágrafo só', () => {
    expect(cleanDescription('A<br><br>\n<br><br>\nB')).toBe('A\n\nB')
    expect(cleanDescription('A\n\n\n\nB')).toBe('A\n\nB')
  })
  it('decodifica entidades', () => {
    expect(cleanDescription('&quot;x&quot; &#039;y&#039; &lt;z&gt;')).toBe(`"x" 'y' <z>`)
  })
  it('vazio ou nulo vira Sem sinopse.', () => {
    expect(cleanDescription(null)).toBe('Sem sinopse.')
    expect(cleanDescription('  ')).toBe('Sem sinopse.')
  })
})

describe('displayTitle', () => {
  it('prefere inglês', () => {
    expect(displayTitle({ english: 'Frieren', romaji: 'Sousou no Frieren' })).toBe('Frieren')
  })
  it('cai para romaji', () => {
    expect(displayTitle({ english: null, romaji: 'Sousou no Frieren' })).toBe('Sousou no Frieren')
  })
  it('sem nenhum título', () => {
    expect(displayTitle({ english: null, romaji: null })).toBe('Sem título')
  })
})

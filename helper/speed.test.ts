import { describe, expect, it } from 'vitest'
import { edgePieces, HEAD_BYTES } from './speed.ts'

const MB = 1024 * 1024

describe('edgePieces', () => {
  it('arquivo grande: começo e fim separados', () => {
    // pedaços de 4 MB, arquivo de 1 GB começando no pedaço 10
    const r = edgePieces(40 * MB, 1024 * MB, 4 * MB)
    expect(r).toEqual([
      { start: 10, end: 11 },
      { start: 264, end: 265 },
    ])
  })

  it('arquivo pequeno: um trecho só, o arquivo inteiro', () => {
    expect(edgePieces(0, HEAD_BYTES, 4 * MB)).toEqual([{ start: 0, end: 1 }])
  })

  it('arquivo fora do alinhamento dos pedaços', () => {
    const r = edgePieces(3 * MB, 100 * MB, 16 * MB)
    expect(r[0]).toEqual({ start: 0, end: 0 })
    expect(r[r.length - 1].end).toBe(Math.floor((103 * MB - 1) / (16 * MB)))
  })

  it('tamanhos inválidos não pedem nada', () => {
    expect(edgePieces(0, 0, 4 * MB)).toEqual([])
    expect(edgePieces(0, 10, 0)).toEqual([])
  })
})

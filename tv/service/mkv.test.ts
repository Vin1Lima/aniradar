// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { makeMkv } from '../test/mkv.ts'
import type { MkvSpec } from '../test/mkv.ts'
import { openMkv } from './mkv.ts'

const SPEC: MkvSpec = {
  secs: 60,
  tracks: [
    { number: 1, type: 'video', codec: 'V_MPEGH/ISO/HEVC' },
    { number: 2, type: 'audio', codec: 'A_AAC', lang: 'jpn', name: 'Original' },
    { number: 3, type: 'audio', codec: 'A_EAC3', lang: 'por', name: 'Dublado' },
    { number: 4, type: 'sub', codec: 'S_TEXT/ASS', lang: 'por', name: 'Completa' },
    { number: 5, type: 'sub', codec: 'S_TEXT/UTF8', lang: 'eng', forced: true, zlib: true },
    { number: 6, type: 'sub', codec: 'S_HDMV/PGS', lang: 'spa' },
  ],
  lines: [
    { track: 4, at: 1, secs: 2, text: '0,0,Default,,0,0,0,,Olá, mundo' },
    { track: 5, at: 3, secs: 1, text: 'Hello' },
    { track: 4, at: 41, secs: 3, text: '1,0,Placa,,0,0,0,,{\\an8}Tóquio' },
  ],
  chapters: [
    { at: 0, title: 'Abertura' },
    { at: 20, title: 'Parte 1' },
  ],
}

/** Um arquivo em que só alguns trechos já chegaram. */
function source(file: Buffer, has: (at: number) => boolean = () => true) {
  const state = { has, fetched: [] as number[] }
  return {
    state,
    size: file.length,
    peek(start: number, length: number) {
      const end = Math.min(file.length, start + length)
      return state.has(start) && state.has(end - 1) ? file.subarray(start, end) : null
    },
    fetch(start: number, length: number, done: (b: Buffer | null) => void) {
      state.fetched.push(start)
      done(file.subarray(start, Math.min(file.length, start + length)))
    },
  }
}

describe('leitura do MKV', () => {
  it('acha as faixas de legenda em texto, os áudios e os capítulos', () => {
    const mkv = openMkv(source(makeMkv(SPEC)))
    expect(mkv.info()).toEqual({
      ready: true,
      subs: [
        { number: 4, codec: 'ass', lang: 'por', title: 'Completa', forced: false },
        { number: 5, codec: 'srt', lang: 'eng', forced: true },
      ],
      audio: [
        { number: 2, codec: 'aac', lang: 'jpn', title: 'Original' },
        { number: 3, codec: 'eac3', lang: 'por', title: 'Dublado' },
      ],
      chapters: [
        { time: 0, title: 'Abertura' },
        { time: 20, title: 'Parte 1' },
      ],
    })
  })

  it('devolve as falas perto do ponto pedido', () => {
    const mkv = openMkv(source(makeMkv(SPEC)))
    expect(mkv.cues(4, 0).cues).toEqual([
      { start: 1, end: 3, text: 'Olá, mundo' },
      { start: 41, end: 44, text: '{\\an8}Tóquio' },
    ])
  })

  it('entende legenda comprimida', () => {
    const mkv = openMkv(source(makeMkv(SPEC)))
    expect(mkv.cues(5, 0).cues).toEqual([{ start: 3, end: 4, text: 'Hello' }])
  })

  it('lê só o que já chegou, e segue quando chega mais', () => {
    const file = makeMkv(SPEC)
    const src = source(file)
    const mkv = openMkv(src)
    const middle = Math.floor(file.length / 2)
    src.state.has = (at) => at < middle
    const first = mkv.cues(4, 0)
    expect(first.cues.map((c) => c.start)).toEqual([1])
    expect(first.until).toBeGreaterThan(10)
    expect(first.until).toBeLessThan(41)
    src.state.has = () => true
    mkv.advance()
    expect(mkv.cues(4, 0).cues.map((c) => c.start)).toEqual([1, 41])
  })

  it('depois de pular, lê do lugar novo mesmo sem ter o meio', () => {
    const file = makeMkv({ ...SPEC, weight: 5000 })
    const src = source(file)
    const mkv = openMkv(src)
    src.state.has = (at) => at < 20_000 || at > file.length * 0.6
    mkv.cues(4, 0)
    expect(mkv.cues(4, 40).cues).toEqual([{ start: 41, end: 44, text: '{\\an8}Tóquio' }])
    // e voltando para o começo, que ainda está lá
    expect(mkv.cues(4, 0).cues.map((c) => c.start)).toContain(1)
  })

  it('sem índice, ainda lê do começo', () => {
    const mkv = openMkv(source(makeMkv({ ...SPEC, noCues: true })))
    expect(mkv.info().ready).toBe(true)
    expect(mkv.cues(4, 0).cues).toHaveLength(2)
  })

  it('pula anexos (fontes) grandes sem baixá-los', () => {
    const file = makeMkv(SPEC)
    const src = source(file)
    openMkv(src)
    expect(src.state.fetched.length).toBeLessThan(20)
  })

  it('arquivo que não é MKV ou está estragado: fica sem legendas, sem quebrar', () => {
    const none = { ready: true, subs: [], audio: [], chapters: [] }
    expect(openMkv(source(Buffer.from('isto não é um vídeo, é só um texto qualquer'))).info()).toEqual(none)
    expect(openMkv(source(Buffer.alloc(0))).info()).toEqual(none)
    const broken = Buffer.from(makeMkv(SPEC))
    broken.fill(0xff, 200)
    const mkv = openMkv(source(broken))
    expect(() => mkv.cues(4, 0)).not.toThrow()
  })
})

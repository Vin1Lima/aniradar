import { expect, it } from 'vitest'
import { activeLines, cleanLine, decodeText, parseSubs } from './subtitles'

it('limpa os códigos do ASS e do SRT', () => {
  expect(cleanLine('{\\i1}Olá,\\Nmundo{\\i0}')).toEqual({ text: 'Olá,\nmundo', top: false })
  expect(cleanLine('<i>Oi</i> <font color="#fff">você</font>')).toEqual({ text: 'Oi você', top: false })
  expect(cleanLine('Tom &amp; Jerry\\h!')).toEqual({ text: 'Tom & Jerry\u00a0!', top: false })
})

it('placa do alto da tela fica no alto, e desenho não vira texto', () => {
  expect(cleanLine('{\\an8}Tóquio')).toEqual({ text: 'Tóquio', top: true })
  expect(cleanLine('{\\pos(320,50)}Escola')).toEqual({ text: 'Escola', top: true })
  expect(cleanLine('{\\p1}m 0 0 l 100 0 100 100{\\p0}')).toBeNull()
  expect(cleanLine('{\\p1}m 0 0 l 9 9{\\p0}Fim')).toEqual({ text: 'Fim', top: false })
  // \pos e \pbo não são desenho
  expect(cleanLine('{\\pbo3}Oi')).toEqual({ text: 'Oi', top: false })
})

it('lê SRT, com vírgula ou ponto, linhas do Windows e sem número', () => {
  const srt = '\ufeff1\r\n00:00:01,500 --> 00:00:03,000\r\nOlá\r\nmundo\r\n\r\n01:02:03.004 --> 01:02:04.000\r\nTchau\r\n'
  expect(parseSubs(srt)).toEqual([
    { start: 1.5, end: 3, text: 'Olá\nmundo', top: false },
    { start: 3723.004, end: 3724, text: 'Tchau', top: false },
  ])
})

it('lê VTT com horas opcionais, nomes e posição', () => {
  const vtt = 'WEBVTT\n\nNOTE nada\n\nintro\n00:01.000 --> 00:02.000 line:0 align:start\n<v Ana>Oi\n'
  expect(parseSubs(vtt)).toEqual([{ start: 1, end: 2, text: 'Oi', top: true }])
})

it('lê ASS pela ordem dos campos do arquivo', () => {
  const ass = [
    '[Script Info]', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    'Comment: 0,0:00:00.00,0:00:09.00,X,,0,0,0,,não', 'Dialogue: 0,0:00:05.10,0:00:07.00,Default,,0,0,0,,Sim, senhor',
    'Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Antes',
  ].join('\n')
  expect(parseSubs(ass)).toEqual([
    { start: 1, end: 2, text: 'Antes', top: false },
    { start: 5.1, end: 7, text: 'Sim, senhor', top: false },
  ])
})

it('mostra só o que vale agora, sem repetir camadas iguais', () => {
  const c = (start: number, end: number, text: string, top = false) => ({ start, end, text, top })
  const cues = [c(1, 3, 'A'), c(1, 3, 'A'), c(2, 4, 'B'), c(2, 4, 'Placa', true)]
  expect(activeLines(cues, 2.5)).toEqual({ top: ['Placa'], bottom: ['A', 'B'] })
  expect(activeLines(cues, 3)).toEqual({ top: ['Placa'], bottom: ['B'] })
  expect(activeLines(cues, 9)).toEqual({ top: [], bottom: [] })
})

it('legenda antiga em Windows-1252 não perde os acentos', () => {
  expect(decodeText(new Uint8Array([0x6e, 0xe3, 0x6f]).buffer)).toBe('não')
  expect(decodeText(new TextEncoder().encode('não').buffer as ArrayBuffer)).toBe('não')
})

import { expect, it } from 'vitest'
import { cleanSubStyle, mpvSubProps } from './subStyle'

it('valor desconhecido some, os outros ficam', () => {
  expect(cleanSubStyle({ size: 'gigante', color: 'yellow' })).toEqual({ color: 'yellow' })
  expect(cleanSubStyle({ size: 'huge', back: 'solid', raised: true, force: true, x: 1 })).toEqual({
    size: 'huge',
    back: 'solid',
    raised: true,
    force: true,
  })
  expect(cleanSubStyle({ raised: 'sim', force: 1, size: 'toString' })).toEqual({})
})

it('lixo vira o padrão', () => {
  for (const v of [null, undefined, [], 'x', 3]) expect(cleanSubStyle(v)).toEqual({})
})

it('sem escolha, cada ajuste do mpv volta ao padrão dele', () => {
  expect(Object.fromEntries(mpvSubProps({}))).toEqual({
    'sub-scale': 1,
    'sub-color': '#FFFFFFFF',
    'sub-border-style': 'outline-and-shadow',
    'sub-back-color': '#AF000000',
    'sub-shadow-offset': 0,
    'sub-pos': 100,
    'sub-ass-override': 'scale',
  })
})

it('grande, amarela, com fundo e mais alta', () => {
  expect(Object.fromEntries(mpvSubProps({ size: 'large', color: 'yellow', back: 'shade', raised: true, force: true }))).toEqual({
    'sub-scale': 1.3,
    'sub-color': '#FFFFE94A',
    'sub-border-style': 'background-box',
    'sub-back-color': '#99000000',
    'sub-shadow-offset': 4,
    'sub-pos': 88,
    'sub-ass-override': 'force',
  })
  expect(Object.fromEntries(mpvSubProps({ size: 'small', back: 'solid' }))).toMatchObject({ 'sub-scale': 0.8, 'sub-back-color': '#FF000000' })
  expect(Object.fromEntries(mpvSubProps({ size: 'huge' }))).toMatchObject({ 'sub-scale': 1.6 })
})

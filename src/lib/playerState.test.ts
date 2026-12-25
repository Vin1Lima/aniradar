import { describe, expect, it } from 'vitest'
import { applyProperty, END_SLACK_SECS, formatTime, INITIAL_STATE, markStarted, mpvCommand, reachedEnd } from './playerState'

describe('applyProperty', () => {
  it('trechos baixados, buffer e fim', () => {
    let s = applyProperty(INITIAL_STATE, 'demuxer-cache-state', {
      'seekable-ranges': [{ start: 0, end: 42.5 }, { start: 600, end: 610 }, { start: 5, end: 'x' }],
    })
    expect(s.buffered).toEqual([
      { start: 0, end: 42.5 },
      { start: 600, end: 610 },
    ])
    s = applyProperty(s, 'paused-for-cache', true)
    s = applyProperty(s, 'cache-buffering-state', 37)
    expect(s).toMatchObject({ buffering: true, bufferPercent: 37 })
    expect(applyProperty(s, 'eof-reached', true).ended).toBe(true)
  })

  it('janela pronta ou tempo na posição inicial não contam como começou', () => {
    expect(applyProperty(INITIAL_STATE, 'vo-configured', true).started).toBe(false)
    expect(applyProperty(INITIAL_STATE, 'time-pos', 3857)).toMatchObject({ time: 3857, started: false })
    expect(markStarted(INITIAL_STATE).started).toBe(true)
  })

  it('lê os capítulos e ignora lixo', () => {
    const data = [{ title: 'OP', time: 60 }, { time: 150 }, { title: 'x' }, null, { title: 3, time: 200 }]
    expect(applyProperty(INITIAL_STATE, 'chapter-list', data).chapters).toEqual([{ title: 'OP', time: 60 }, { time: 150 }, { time: 200 }])
    expect(applyProperty(INITIAL_STATE, 'chapter-list', null).chapters).toEqual([])
  })

  it('valores estranhos não estragam o estado', () => {
    expect(applyProperty(INITIAL_STATE, 'volume', null).volume).toBe(100)
    expect(applyProperty(INITIAL_STATE, 'time-pos', null)).toBe(INITIAL_STATE)
    expect(applyProperty(INITIAL_STATE, 'outra', 1)).toBe(INITIAL_STATE)
  })
})

describe('reachedEnd', () => {
  const at = (time: number, duration: number | null, ended = true) => ({ ...INITIAL_STATE, started: true, ended, time, duration })

  it('o mpv parou no fim do vídeo: acabou', () => {
    expect(reachedEnd(at(1440, 1440))).toBe(true)
    // o último quadro fica um pouco antes da duração do arquivo
    expect(reachedEnd(at(1439.2, 1440))).toBe(true)
    expect(reachedEnd(at(1440 - END_SLACK_SECS, 1440))).toBe(true)
  })

  it('o mpv parou no meio (o vídeo deixou de chegar): não acabou', () => {
    expect(reachedEnd(at(600, 1440))).toBe(false)
    expect(reachedEnd(at(1440 - END_SLACK_SECS - 1, 1440))).toBe(false)
  })

  it('sem saber a duração, vale o que o mpv diz', () => {
    expect(reachedEnd(at(600, null))).toBe(true)
    expect(reachedEnd(at(600, 0))).toBe(true)
  })

  it('tocando, não acabou, nem no último segundo', () => {
    expect(reachedEnd(at(1440, 1440, false))).toBe(false)
    expect(reachedEnd(at(600, null, false))).toBe(false)
  })
})

describe('mpvCommand', () => {
  it('limita volume, velocidade e atraso da legenda', () => {
    expect(mpvCommand({ type: 'volume', value: 500 })).toEqual(['set_property', 'volume', 130])
    expect(mpvCommand({ type: 'speed', value: 10 })).toEqual(['set_property', 'speed', 3])
    expect(mpvCommand({ type: 'sub-delay', value: 0.349 })).toEqual(['set_property', 'sub-delay', 0.3])
    expect(mpvCommand({ type: 'seek', to: -5 })).toEqual(['seek', 0, 'absolute'])
  })

  it('recusa pedidos inválidos', () => {
    expect(mpvCommand({ type: 'track', kind: 'audio', id: -1 })).toBeNull()
    expect(mpvCommand({ type: 'volume', value: Number.NaN })).toBeNull()
    expect(mpvCommand({ type: 'quit' } as never)).toBeNull()
    // reabrir o vídeo não é um comando do mpv: quem faz é o MpvController
    expect(mpvCommand({ type: 'retry' })).toBeNull()
  })
})

describe('formatTime', () => {
  it('minutos e horas', () => {
    expect(formatTime(75)).toBe('1:15')
    expect(formatTime(3725)).toBe('1:02:05')
    expect(formatTime(null)).toBe('--:--')
  })
})

describe('trackLabel', () => {
  it('nomeia idiomas com região', async () => {
    const { trackLabel } = await import('./desktop')
    expect(trackLabel({ id: 2, type: 'audio', lang: 'en-US', title: 'Inglês 5.1', codec: 'aac', selected: false, external: false })).toBe(
      'Inglês 5.1 · AAC',
    )
    expect(trackLabel({ id: 1, type: 'sub', lang: 'pt-BR', codec: 'subrip', selected: true, external: false })).toBe(
      'Português (Brasil) · SUBRIP',
    )
  })
})

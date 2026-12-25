import { beforeEach, expect, it, vi } from 'vitest'
import { createAvPlay } from './avplay'
import { fakeAvPlay } from './fakeAvPlay'
import type { VideoEvents } from './video'

const TRACKS = [
  { index: 0, type: 'VIDEO', extra_info: '{"fourCC":"H264"}' },
  { index: 1, type: 'AUDIO', extra_info: '{"language":"jpn","channels":"2","fourCC":"AACL"}' },
  { index: 2, type: 'AUDIO', extra_info: '{"language":"por","channels":"6","fourCC":"AC-3"}' },
  { index: 3, type: 'TEXT', extra_info: '{"track_lang":"por","fourCC":"TTML"}' },
]
const listen = () =>
  ({ ready: vi.fn(), time: vi.fn(), buffering: vi.fn(), seeked: vi.fn(), ended: vi.fn(), error: vi.fn(), text: vi.fn() }) satisfies VideoEvents

let tv: ReturnType<typeof fakeAvPlay>
let on: ReturnType<typeof listen>
let video: ReturnType<typeof createAvPlay>
beforeEach(() => {
  tv = fakeAvPlay(TRACKS)
  on = listen()
  video = createAvPlay(tv.api)
})

it('abre, prepara e toca do começo, em tela cheia', () => {
  video.open('http://x/a.mkv', undefined, on)
  expect(tv.fake.url).toBe('http://x/a.mkv')
  tv.fake.prepared()
  expect(on.ready).toHaveBeenCalledWith(1400)
  expect(tv.fake.state()).toBe('PLAYING')
  tv.fake.tick(1500)
  expect(on.time).toHaveBeenLastCalledWith(1.5)
  expect(video.audio()).toEqual([
    { index: 1, lang: 'jpn', codec: 'aac', selected: true },
    { index: 2, lang: 'por', codec: 'ac3', selected: false },
  ])
  expect(video.texts()).toEqual([{ index: 3, lang: 'por', codec: 'ttml', selected: false }])
})

it('continua de onde parou: pula antes de tocar; se a TV recusar o pulo, toca e pula depois', () => {
  video.open('u', 300, on)
  tv.fake.prepared()
  expect(tv.fake.seekingTo).toBe(300_000)
  expect(tv.fake.state()).toBe('READY')
  tv.fake.seeked()
  expect(tv.fake.state()).toBe('PLAYING')

  video.open('v', 300, on)
  tv.fake.prepared()
  tv.fake.seeked(false)
  expect(tv.fake.state()).toBe('PLAYING')
  tv.fake.tick(200)
  expect(tv.fake.seekingTo).toBe(300_000)
})

it('nada é chamado durante um pulo: vale o último pulo pedido, e a pausa espera', () => {
  video.open('u', undefined, on)
  tv.fake.prepared()
  tv.fake.tick(1000)
  video.seek(100)
  video.seek(200)
  video.seek(330)
  video.setAudio(2)
  video.pause()
  expect(tv.fake.seekingTo).toBe(100_000)
  tv.fake.seeked()
  expect(tv.fake.seekingTo).toBe(330_000)
  expect(on.seeked).not.toHaveBeenCalled()
  tv.fake.seeked()
  expect(on.seeked).toHaveBeenCalledTimes(1)
  expect(tv.fake.selected.AUDIO).toBe(2)
  expect(tv.fake.state()).toBe('PAUSED')
})

it('trocar o áudio em pausa vale quando voltar a tocar', () => {
  video.open('u', undefined, on)
  tv.fake.prepared()
  video.pause()
  video.setAudio(2)
  expect(tv.fake.selected.AUDIO).toBeUndefined()
  video.play()
  expect(tv.fake.selected.AUDIO).toBe(2)
})

it('avisos atrasados do vídeo anterior não mexem no novo', () => {
  video.open('u', undefined, on)
  const old = tv.fake.prepare!
  const late = tv.fake.listeners[0]
  const next = listen()
  video.open('v', undefined, next)
  old.ok()
  late.onerror('PLAYER_ERROR_CONNECTION_FAILED')
  late.oncurrentplaytime(5000)
  expect(on.error).not.toHaveBeenCalled()
  expect(next.error).not.toHaveBeenCalled()
  expect(next.time).not.toHaveBeenCalled()
  expect(tv.fake.calls).not.toContain('play')
  tv.fake.prepared()
  expect(next.ready).toHaveBeenCalled()
})

it('os erros viram avisos em português, uma vez só', () => {
  video.open('u', undefined, on)
  tv.fake.prepare!.err({ name: 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT' })
  tv.fake.listener!.onerror('PLAYER_ERROR_NOT_SUPPORTED_FORMAT')
  expect(on.error).toHaveBeenCalledTimes(1)
  expect(on.error.mock.calls[0][0]).toContain('não toca este formato')
})

it('se a TV recusa abrir na hora, também avisa', () => {
  tv.api.open = () => {
    throw new Error('PLAYER_ERROR_INVALID_URI')
  }
  video.open('u', undefined, on)
  expect(on.error).toHaveBeenCalledTimes(1)
})

it('a TV que não responde ao pulo não trava os botões para sempre', () => {
  vi.useFakeTimers()
  video.open('u', undefined, on)
  tv.fake.prepared()
  video.seek(50)
  vi.advanceTimersByTime(20_000)
  expect(on.seeked).toHaveBeenCalled()
  vi.useRealTimers()
})

it('sair e voltar para o app: suspende e retoma; fechar fecha', () => {
  video.open('u', undefined, on)
  tv.fake.prepared()
  video.suspend()
  video.resume()
  expect(tv.fake.calls).toContain('restore')
  video.close()
  expect(tv.fake.state()).toBe('NONE')
  video.close()
  video.seek(10)
  video.play()
  expect(on.error).not.toHaveBeenCalled()
})

it('continuar um torrent lento: a TV demora mais que o prazo no pulo, e o vídeo começa quando ela responde', () => {
  vi.useFakeTimers()
  video.open('u', 300, on)
  tv.fake.prepared()
  vi.advanceTimersByTime(40_000)
  expect(tv.fake.state()).toBe('READY')
  tv.fake.seeked()
  expect(tv.fake.state()).toBe('PLAYING')
  tv.fake.tick(300_200)
  expect(on.time).toHaveBeenLastCalledWith(300.2)
  expect(tv.fake.seekingTo).toBeNull()
  vi.useRealTimers()
})

it('apertar Home com o vídeo ainda abrindo: espera a volta para tocar, sem erro', () => {
  video.open('u', undefined, on)
  video.suspend()
  tv.fake.prepared()
  expect(tv.fake.state()).toBe('READY')
  video.resume()
  expect(on.error).not.toHaveBeenCalled()
  expect(tv.fake.state()).toBe('PLAYING')

  video.open('v', 300, on)
  tv.fake.prepared()
  video.suspend()
  video.resume()
  tv.fake.seeked()
  expect(on.error).not.toHaveBeenCalled()
  expect(tv.fake.state()).toBe('PLAYING')
})

it('Home no meio de um pulo: suspende quando o pulo acaba e retoma na volta', () => {
  video.open('u', undefined, on)
  tv.fake.prepared()
  video.seek(100)
  video.suspend()
  tv.fake.seeked()
  expect(tv.fake.calls).toContain('suspend')
  video.resume()
  expect(tv.fake.calls).toContain('restore')
  expect(on.error).not.toHaveBeenCalled()
})

it('TV que só pula tocando: o tempo do começo não é avisado, para não apagar onde parou', () => {
  video.open('u', 300, on)
  tv.fake.prepared()
  tv.fake.seeked(false)
  tv.fake.tick(200)
  tv.fake.tick(400)
  expect(on.time).not.toHaveBeenCalled()
  tv.fake.seeked()
  tv.fake.tick(300_100)
  expect(on.time).toHaveBeenLastCalledWith(300.1)
})

it('depois do fim, um aviso de tempo atrasado não desfaz o fim', () => {
  video.open('u', undefined, on)
  tv.fake.prepared()
  tv.fake.tick(1000)
  tv.fake.listener!.onstreamcompleted()
  tv.fake.tick(1_400_000)
  expect(on.ended).toHaveBeenCalledTimes(1)
  expect(on.time).toHaveBeenCalledTimes(1)
})

it('vídeo que só atende quem pediu o endereço: a TV se apresenta igual, antes de preparar', () => {
  video.open('https://v.test/a.mp4', undefined, on, 'ViStream')
  expect(tv.fake.properties).toEqual({ USER_AGENT: 'ViStream' })
  expect(tv.fake.calls.indexOf('setStreamingProperty')).toBeLessThan(tv.fake.calls.indexOf('prepareAsync'))
})

it('sem pedido de identificação, a TV abre do jeito dela', () => {
  video.open('https://v.test/a.mp4', undefined, on)
  expect(tv.fake.properties).toEqual({})
})

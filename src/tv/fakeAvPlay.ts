// AVPlay falso para os testes: recusa, como o da TV, toda chamada feita no estado errado.
import type { AvListener, AvPlayApi } from './avplay'

type State = 'NONE' | 'IDLE' | 'READY' | 'PLAYING' | 'PAUSED'

export function fakeAvPlay(tracks: { index: number; type: string; extra_info: string }[] = [], duration = 1400_000) {
  let state: State = 'NONE'
  let seeking: { ms: number; ok?: () => void; err?: (e: unknown) => void } | null = null
  const calls: string[] = []
  const need = (name: string, ...ok: State[]) => {
    if (seeking && name !== 'stop' && name !== 'close') throw new Error(`${name} durante um seekTo`)
    if (!ok.includes(state)) throw new Error(`PLAYER_ERROR_INVALID_STATE: ${name} em ${state}`)
    calls.push(name)
  }
  const fake = {
    calls,
    listener: null as AvListener | null,
    /** o listener de cada vídeo aberto, para mandar avisos atrasados */
    listeners: [] as AvListener[],
    prepare: null as { ok: () => void; err: (e: unknown) => void } | null,
    url: '',
    now: 0,
    selected: {} as Record<string, number>,
    silent: false,
    /** o que foi pedido com setStreamingProperty */
    properties: {} as Record<string, string>,
    state: () => state,
    prepared() {
      state = 'READY'
      fake.prepare!.ok()
    },
    tick(ms: number) {
      fake.now = ms
      fake.listener!.oncurrentplaytime(ms)
    },
    get seekingTo() {
      return seeking?.ms ?? null
    },
    seeked(ok = true) {
      const s = seeking!
      seeking = null
      if (ok) fake.now = s.ms
      ;(ok ? s.ok : s.err)?.({ name: 'PLAYER_ERROR_SEEK_FAILED' })
    },
  }
  const api: AvPlayApi = {
    getState: () => state,
    open(url) {
      need('open', 'NONE', 'IDLE')
      state = 'IDLE'
      fake.url = url
    },
    close() {
      need('close', 'NONE', 'IDLE', 'READY', 'PLAYING', 'PAUSED')
      seeking = null
      state = 'NONE'
    },
    stop() {
      need('stop', 'NONE', 'IDLE', 'READY', 'PLAYING', 'PAUSED')
      seeking = null
      state = 'IDLE'
    },
    setListener(l) {
      need('setListener', 'IDLE')
      fake.listener = l
      fake.listeners.push(l)
    },
    setDisplayRect: () => need('setDisplayRect', 'IDLE', 'READY', 'PLAYING', 'PAUSED'),
    setDisplayMethod: () => need('setDisplayMethod', 'IDLE', 'READY', 'PLAYING', 'PAUSED'),
    prepareAsync(ok, err) {
      need('prepareAsync', 'IDLE', 'READY')
      fake.prepare = { ok: ok!, err: err! }
    },
    play() {
      need('play', 'READY', 'PLAYING', 'PAUSED')
      state = 'PLAYING'
    },
    pause() {
      need('pause', 'PLAYING', 'PAUSED')
      state = 'PAUSED'
    },
    seekTo(ms, ok, err) {
      need('seekTo', 'IDLE', 'READY', 'PLAYING', 'PAUSED')
      seeking = { ms, ok, err }
    },
    getDuration: () => duration,
    getCurrentTime: () => fake.now,
    getTotalTrackInfo() {
      need('getTotalTrackInfo', 'PLAYING', 'PAUSED')
      return tracks
    },
    getCurrentStreamInfo() {
      need('getCurrentStreamInfo', 'PLAYING', 'PAUSED')
      const audio = tracks.find((t) => t.type === 'AUDIO' && t.index === (fake.selected.AUDIO ?? t.index))
      return audio ? [audio] : []
    },
    setSelectTrack(type, index) {
      need('setSelectTrack', ...((type === 'TEXT' ? ['PLAYING', 'PAUSED'] : ['PLAYING']) as State[]))
      fake.selected[type] = index
    },
    setSilentSubtitle(on) {
      need('setSilentSubtitle', 'PLAYING', 'PAUSED')
      fake.silent = on
    },
    setStreamingProperty(name, value) {
      need('setStreamingProperty', 'IDLE')
      fake.properties[name] = value
    },
    suspend: () => need('suspend', 'READY', 'PLAYING', 'PAUSED'),
    restore: () => need('restore', 'NONE', 'PLAYING', 'PAUSED'),
  }
  return { api, fake }
}

// O vídeo do próprio navegador no lugar do AVPlay: só para testar o app da TV no PC.
import type { Video, VideoEvents } from './video'

export function createHtmlVideo(el: HTMLVideoElement): Video {
  let on: VideoEvents | null = null
  let run = 0
  return {
    open(url, start, events) {
      const my = ++run
      on = events
      const mine = (fn: () => void) => () => my === run && fn()
      el.onloadedmetadata = mine(() => {
        events.ready(Number.isFinite(el.duration) ? el.duration : null)
        if (start) el.currentTime = start
        void el.play().catch(() => {})
      })
      el.ontimeupdate = mine(() => el.currentTime > 0 && events.time(el.currentTime))
      el.onwaiting = mine(() => events.buffering(0))
      el.onplaying = mine(() => events.buffering(null))
      el.onseeked = mine(() => events.seeked())
      el.onended = mine(() => events.ended())
      el.onerror = mine(() => events.error('O navegador não toca este formato de vídeo.'))
      el.src = url
    },
    play: () => void el.play().catch(() => {}),
    pause: () => el.pause(),
    seek(to) {
      if (on) el.currentTime = to
    },
    audio: () => [],
    texts: () => [],
    setAudio: () => {},
    setText: () => {},
    suspend: () => el.pause(),
    resume: () => {},
    close() {
      run++
      on = null
      el.removeAttribute('src')
      el.load()
    },
  }
}

// A página que os amigos veem, no navegador (pelo link) ou no Discord: toca os pedaços do filme no relógio de quem começou.
import { rooms } from './config.js'
import { findRoom } from './room.js'
import { codecs, correction, nextSegment, target, zoom } from './sync.js'

const $ = (id) => document.getElementById(id)
const video = $('video')
const query = new URLSearchParams(location.search)
const inDiscord = location.hostname.endsWith('.discordsays.com')
const app = location.hostname.split('.')[0]
/** por onde chegar à sala; no site do ViStream, só depois de perguntar qual é */
let base = rooms ? null : inDiscord ? '/.proxy' : ''
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))

// avisa o Discord de que a atividade carregou
if (inDiscord && query.get('frame_id')) {
  const hello = { v: 1, encoding: 'json', client_id: app, frame_id: query.get('frame_id') }
  ;(window.parent.opener ?? window.parent).postMessage([0, hello], document.referrer || '*')
}

// o Discord do PC não decodifica H.264: AV1 + Opus
const TYPE = 'video/mp4; codecs="av01.0.08M.08,opus"'
const canPlay = 'MediaSource' in window && MediaSource.isTypeSupported(TYPE)
const AHEAD_SECS = 30

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
/** a chave da sala, que vem no link dos convidados */
const key = /^#([\w-]{20,80})$/.exec(location.hash)?.[1]
/** com a chave, entra direto; quem está na mesma atividade do Discord entra junto; o resto pede um por um */
const group = key || query.get('instance_id') || random()

let room = null
let gate = null // o que falta para entrar: { wait: número } ou { refused: true }
let offset = 0 // relógio do PC de quem começou menos o daqui
let joined = false
let lost = false
let closed = false // perguntou, e não há sala aberta
let full = false
let broken = false
const now = () => Date.now() + offset
const here = () => target(room, now())

// ---- estado da sala ----
async function syncClock() {
  let best = Infinity
  for (let i = 0; i < 5; i++) {
    if (base === null) return
    try {
      const t = Date.now()
      const { now: there } = await (await fetch(`${base}/hora`, { cache: 'no-store' })).json()
      const trip = Date.now() - t
      // a resposta mais rápida é a que menos erra
      if (trip < best) {
        best = trip
        offset = there - (t + trip / 2)
      }
    } catch {
      // a próxima tentativa resolve
    }
    await wait(200)
  }
}

async function listen() {
  const id = random()
  let version = ''
  let misses = 0
  let search = !!rooms // perguntar de novo qual é a sala
  for (;;) {
    try {
      if (search) {
        const found = await findRoom(rooms, app)
        closed = found === null
        if (found !== base) {
          leaveRoom()
          version = ''
          base = found
          void syncClock()
        }
        if (closed) {
          misses = 0
          lost = false
          show()
          await wait(5000)
          continue
        }
        search = false
      }
      const res = await fetch(`${base}/estado?v=${version}&id=${id}&g=${encodeURIComponent(group)}`, { cache: 'no-store', signal: AbortSignal.timeout(25_000) })
      full = res.status === 503
      if (!res.ok) throw new Error(String(res.status))
      const next = await res.json()
      gate = next.wait || next.refused ? next : null
      if (gate) {
        leaveRoom()
        version = ''
        misses = 0
        lost = false
        show()
        await wait(gate.refused ? 5000 : 1500)
        continue
      }
      if (lost) void syncClock()
      room = next
      version = next.v
      misses = 0
      lost = false
      openRun()
    } catch {
      if (++misses >= 3) {
        lost = true
        // quem começou pode ter aberto outra sala, em outro endereço
        search = !!rooms && !full
      }
      await wait(Math.min(5000, 500 * misses))
    }
    show()
  }
}

// ---- vídeo ----
const ranges = () => Array.from({ length: video.buffered.length }, (_, i) => [video.buffered.start(i), video.buffered.end(i)])

async function download(run, name) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(`${base}/v/${run}/${name}?g=${encodeURIComponent(group)}`, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) throw new Error(String(res.status))
      return await res.arrayBuffer()
    } catch (err) {
      if (i >= 3) throw err
      await wait(400 * (i + 1))
      // enquanto esperava, a sala pode ter fechado ou começado outro vídeo
      if (room?.run?.id !== run) throw err
    }
  }
}

let current = null
/** A sala fechou ou mudou de endereço: o vídeo dela não serve mais. */
function leaveRoom() {
  room = null
  if (current === null) return
  current = null
  video.removeAttribute('src')
  video.load()
}

/** Cada conversão começa em outro ponto do filme: outro vídeo, do zero. */
function openRun() {
  const id = room.run?.segments.length ? room.run.id : null
  if (id === current || !canPlay) return
  if (id === null && room.run) return // conversão nova, ainda sem nada: o que estava na tela fica
  current = id
  broken = false
  if (id === null) {
    video.removeAttribute('src')
    video.load()
  } else void playRun(id)
}

async function playRun(id) {
  const mine = () => current === id
  for (let tries = 0; mine() && tries < 3; tries++) {
    try {
      await feed(id, mine)
    } catch (err) {
      console.warn('vídeo', err)
      await wait(1000)
    }
  }
  if (mine()) broken = true
}

async function feed(id, mine) {
  const init = await download(id, 'init.mp4')
  if (!mine()) return
  const source = new MediaSource()
  video.src = URL.createObjectURL(source)
  await new Promise((ok) => source.addEventListener('sourceopen', ok, { once: true }))
  URL.revokeObjectURL(video.src)
  const buffer = source.addSourceBuffer(`video/mp4; codecs="${codecs(init)}"`)
  const act = (work) =>
    new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error('o vídeo não respondeu')), 8000)
      buffer.addEventListener('updateend', () => (clearTimeout(timer), video.error ? no(video.error) : ok()), { once: true })
      work()
    })
  // os pedaços contam o tempo a partir do começo da conversão
  buffer.timestampOffset = room.run.start
  await act(() => buffer.appendBuffer(init))
  if (room.duration) source.duration = room.duration
  while (mine()) {
    if (video.error) throw video.error
    const pos = here()
    const next = room.run?.id === id ? nextSegment(room.run.segments, ranges(), pos) : null
    if (!next || next.from > pos + AHEAD_SECS) {
      await wait(200)
      continue
    }
    const data = await download(id, `lista${next.n}.m4s`)
    if (!mine()) return
    await act(() => buffer.appendBuffer(data))
    const [first] = ranges()
    if (first && first[0] < video.currentTime - 60) await act(() => buffer.remove(0, video.currentTime - 30))
  }
}

/** Mantém o vídeo no ponto da sala. */
function follow() {
  if (!room || !joined || !video.duration) return
  const pos = here()
  const diff = video.currentTime - pos
  const ready = ranges().some(([from, to]) => pos >= from - 0.1 && pos < to)
  if (room.paused) {
    if (!video.paused) video.pause()
    if (ready && !video.seeking && Math.abs(diff) > 0.05) video.currentTime = pos
    return
  }
  const { jump, rate } = correction(diff, room.speed)
  if (jump && ready && !video.seeking) video.currentTime = pos + 0.05
  video.playbackRate = rate
  if (video.paused && ready) video.play().catch(() => {})
}

// ---- tela ----
const clock = (s) => {
  const t = Math.max(0, Math.floor(s))
  const mm = String(Math.floor(t / 60) % 60).padStart(t >= 3600 ? 2 : 1, '0')
  return `${t >= 3600 ? `${Math.floor(t / 3600)}:` : ''}${mm}:${String(t % 60).padStart(2, '0')}`
}

const NO_AV1 = inDiscord
  ? 'Este aparelho não toca o formato do vídeo (AV1). Tente pelo Discord do computador.'
  : 'Este aparelho ou navegador não toca este vídeo (formato AV1). Abra o link num computador, no Chrome, no Edge ou no Firefox.'

/** O que impede de entrar, mostrado já na capa. */
function doorText() {
  if (!canPlay) return NO_AV1
  if (gate?.wait) return `Esperando quem começou deixar entrar. O número ${inDiscord ? 'desta atividade' : 'do seu pedido'} é ${gate.wait}.`
  if (gate?.refused) return `Quem começou não deixou ${inDiscord ? 'esta atividade' : 'você'} entrar.`
  return ''
}

function message() {
  if (!canPlay) return NO_AV1
  if (full) return 'A sala está cheia.'
  if (closed) return 'Nenhuma sala aberta. Quem começou precisa abrir a sala no ViStream.'
  if (gate) return doorText()
  if (lost) return 'Sem contato com quem começou a sessão. Tentando de novo…'
  if (!room) return 'Conectando…'
  if (!room.title) return 'Esperando quem começou abrir um vídeo.'
  if (room.failed) return 'O ViStream de quem começou não conseguiu preparar este vídeo.'
  if (broken) return `O vídeo não abriu neste aparelho. ${inDiscord ? 'Saia da atividade e entre de novo.' : 'Recarregue a página.'}`
  const pos = here()
  if (!ranges().some(([from, to]) => pos >= from - 0.3 && pos < to)) return 'Preparando o vídeo…'
  return ''
}

// ---- a imagem em telas largas ----
const FITS = { whole: 'Imagem inteira', wide: 'Imagem ampliada', fill: 'Imagem na tela toda' }
let fit = 'whole'
let fitSaid = 0 // até quando mostrar o nome da escolha

function fitImage() {
  const screen = innerWidth / innerHeight
  const film = video.videoWidth / video.videoHeight || screen
  // a legenda vem gravada na imagem: a parte de baixo não pode ser cortada, nem os lados
  const captions = room?.sub !== false
  const canFit = screen >= 1 && zoom('fill', screen, film) > 1 && !(captions && film > screen)
  $('imagem').hidden = !canFit
  video.style.transformOrigin = captions ? '50% 100%' : '50% 50%'
  video.style.scale = String(canFit ? zoom(fit, screen, film) : 1)
  $('imagem').setAttribute('aria-label', `${FITS[fit]}. Trocar`)
  $('imagem').title = `${FITS[fit]}. Trocar (Z)`
  $('imagem').dataset.fit = fit
}

function changeFit() {
  if (!joined || $('imagem').hidden) return
  const names = Object.keys(FITS)
  fit = names[(names.indexOf(fit) + 1) % names.length]
  fitSaid = Date.now() + 1800
  show()
}
$('imagem').onclick = changeFit
addEventListener('resize', fitImage)
video.addEventListener('resize', fitImage)

function show() {
  fitImage()
  $('nome').textContent = $('titulo').textContent = room?.title ?? 'ViStream'
  $('tempo').textContent = room?.title ? `${clock(here())}${room.duration ? ` / ${clock(room.duration)}` : ''}${room.paused ? ' (pausado)' : ''}` : ''
  $('pedido').textContent = doorText()
  $('pedido').hidden = $('pedido').textContent === ''
  $('entrar').hidden = !$('pedido').hidden
  const text = joined ? message() || (Date.now() < fitSaid ? FITS[fit] : '') : ''
  $('aviso').textContent = text
  $('aviso').hidden = !text
}

$('volume').oninput = () => (video.volume = Number($('volume').value))
// ---- tela cheia ----
$('tela').hidden = !document.fullscreenEnabled
function toggleFull() {
  if (!joined || !document.fullscreenEnabled) return
  if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {})
  // a página inteira, e não só o vídeo: os avisos e o volume continuam à mão
  void document.documentElement
    .requestFullscreen()
    // no celular, deita a tela; onde não dá, fica como está
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {})
}
$('tela').onclick = toggleFull
video.ondblclick = toggleFull
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
  if (e.key.toLowerCase() === 'f') toggleFull()
  if (e.key.toLowerCase() === 'z') changeFit()
})
document.addEventListener('fullscreenchange', () => {
  const name = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia'
  $('tela').setAttribute('aria-label', name)
  $('tela').title = `${name} (F)`
})

// o navegador só deixa tocar com som depois de um clique
$('entrar').onclick = () => {
  joined = true
  $('capa').hidden = true
  video.play().catch(() => {})
  follow()
  show()
}
let idle
let waking = false // o toque que mostrou os controles não aperta o botão que estava escondido ali
const wake = (e) => {
  if (e.type !== 'pointermove') waking = e.type === 'pointerdown' && document.body.classList.contains('parado')
  document.body.classList.remove('parado')
  clearTimeout(idle)
  idle = setTimeout(() => joined && document.body.classList.add('parado'), 3000)
}
for (const ev of ['pointermove', 'pointerdown', 'keydown']) addEventListener(ev, wake)
addEventListener(
  'click',
  (e) => {
    if (!waking) return
    waking = false
    e.stopPropagation()
    e.preventDefault()
  },
  true,
)

setInterval(() => {
  follow()
  show()
}, 500)
setInterval(syncClock, 60_000)
void syncClock()
void listen()

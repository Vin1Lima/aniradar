// Primeira coisa que roda na TV: abre a versão nova das telas, se uma foi baixada, ou a do pacote instalado.
// Vai para a TV como está (JavaScript de 2015). Não se atualiza sozinho: quem baixa é o src/tv/update.ts.
(function () {
  var VERSION = '__VERSION__'
  var SHELL = '__SHELL__'
  var KEY = 'vistream:tv-update'
  var TRIES = 3
  var READ_MS = 4000
  var OPEN_MS = 30000
  var started = false

  function read() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {}
    } catch (e) {
      return {}
    }
  }
  function write(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify(s))
    } catch (e) {}
  }
  function newer(a, b) {
    var x = String(a).split('.')
    var y = String(b).split('.')
    for (var i = 0; i < 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i]
    return false
  }
  function usable(v) {
    return v.shell === SHELL && newer(v.version, VERSION) && v.version !== state.bad
  }
  /** Volta para a anterior (ou, sem ela, para a do pacote). */
  function back() {
    state.now = state.before
    delete state.before
  }
  function run(code) {
    var el = document.createElement('script')
    el.text = code
    document.body.appendChild(el)
    document.body.removeChild(el)
  }

  /** As telas que vieram no pacote. */
  function own() {
    if (started) return
    started = true
    var css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = 'app.css'
    document.head.appendChild(css)
    var js = document.createElement('script')
    js.src = 'app.js'
    document.body.appendChild(js)
  }

  /** As telas baixadas. */
  function fresh(code) {
    if (started) return
    run('window.vistreamTv.runs = true')
    if (!tv.runs) {
      // esta TV não deixa rodar o que foi baixado: daqui em diante o app só avisa que há versão nova
      tv.blocked = state.blocked = true
      delete state.now
      delete state.before
      write(state)
      return own()
    }
    started = true
    var version = (tv.version = state.now.version)
    var timer
    var failed = function () {
      clearTimeout(timer)
      state = read()
      if (!state.now || state.now.version !== version) return
      state.bad = version
      back()
      write(state)
      location.reload()
    }
    timer = setTimeout(failed, OPEN_MS)
    var empty = function () {
      return !document.getElementById('root').firstChild
    }
    var onError = function () {
      setTimeout(function () {
        if (empty()) failed()
      }, 3000)
    }
    window.addEventListener('error', onError)
    tv.ok = function () {
      tv.ok = function () {}
      clearTimeout(timer)
      window.removeEventListener('error', onError)
      state = read()
      if (state.now && state.now.version === version) {
        state.now.tries = 0
        write(state)
      }
    }
    var css = document.createElement('style')
    css.appendChild(document.createTextNode(code.css))
    document.head.appendChild(css)
    run(code.js)
  }

  var state = read()
  var tv = (window.vistreamTv = { version: VERSION, shell: SHELL, blocked: !!state.blocked, ok: function () {} })
  while (state.now && (!usable(state.now) || state.now.tries >= TRIES)) {
    if (usable(state.now)) state.bad = state.now.version
    back()
  }
  if (!state.now) {
    write(state)
    return own()
  }
  state.now.tries = (state.now.tries || 0) + 1
  write(state)

  // o que foi baixado não pôde ser lido: desta vez abre a do pacote
  setTimeout(own, READ_MS)
  try {
    var ask = indexedDB.open('vistream-tv', 1)
    ask.onupgradeneeded = function () {
      ask.result.createObjectStore('code')
    }
    ask.onerror = own
    ask.onsuccess = function () {
      try {
        var get = ask.result.transaction('code').objectStore('code').get(state.now.version)
        get.onerror = own
        get.onsuccess = function () {
          ask.result.close()
          if (get.result) fresh(get.result)
          else own()
        }
      } catch (e) {
        own()
      }
    }
  } catch (e) {
    own()
  }
})()

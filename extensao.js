// Dentro do quadro isolado: põe o código da extensão num trabalhador à parte (um laço sem fim não trava a tela)
// e repassa as mensagens entre ele e o app. O trabalhador herda a regra da página: nada de internet.
;(function () {
  var glue = function () {
    var n = 0
    var waiting = new Map()
    var post = self.postMessage.bind(self)
    var ask = function (op, args) {
      return new Promise(function (ok, no) {
        waiting.set(++n, [ok, no])
        post({ tipo: 'pedir', id: n, op: op, args: args })
      })
    }
    var getText = function (url, opts) {
      return ask('texto', [String(url), opts && opts.referer ? String(opts.referer) : null])
    }
    var deps = {
      getText: getText,
      getJson: function (url) {
        return getText(url).then(JSON.parse)
      },
      anime: function (id) {
        return ask('anime', [String(id)])
      },
    }
    self.onmessage = function (e) {
      var m = e.data
      if (m.tipo === 'resposta') {
        var w = waiting.get(m.id)
        waiting.delete(m.id)
        if (w) m.erro === undefined ? w[0](m.valor) : w[1](new Error(m.erro))
      } else if (m.tipo === 'rodar') {
        Promise.resolve()
          .then(function () {
            return self.extensao.streams(m.caminho, deps)
          })
          .then(
            function (videos) {
              post({ tipo: 'fim', videos: videos })
            },
            function (err) {
              post({ tipo: 'erro', mensagem: String((err && err.message) || err) })
            },
          )
      }
    }
  }
  var app = window.parent
  var up = function (m) {
    app.postMessage(m, '*')
  }
  var worker = null
  window.addEventListener('message', function (e) {
    if (e.source !== app || !e.data) return
    if (e.data.tipo === 'rodar' && !worker) {
      // "base": o que falta no navegador das TVs antigas, antes do código da extensão
      var code = new Blob([e.data.base || '', '\n;', e.data.codigo, '\n;(', String(glue), ')()'], { type: 'text/javascript' })
      worker = new Worker(URL.createObjectURL(code))
      worker.onmessage = function (m) {
        up(m.data)
      }
      worker.onerror = function (err) {
        up({ tipo: 'erro', mensagem: String(err.message || 'código com erro') })
      }
      worker.postMessage({ tipo: 'rodar', caminho: e.data.caminho })
    } else if (worker && e.data.tipo === 'resposta') worker.postMessage(e.data)
  })
  up({ tipo: 'pronto' })
})()

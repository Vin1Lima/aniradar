// O que falta nos navegadores das TVs antigas (o da linha 2017 é de 2015). Precisa vir antes de tudo.
import 'core-js/stable'
import 'abortcontroller-polyfill/dist/polyfill-patch-fetch'

if (typeof AbortSignal !== 'undefined' && !AbortSignal.timeout) {
  AbortSignal.timeout = (ms: number) => {
    const abort = new AbortController()
    setTimeout(() => abort.abort(), ms)
    return abort.signal
  }
}

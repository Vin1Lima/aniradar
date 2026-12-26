// Ponte entre a página e o processo principal. Só expõe o que o app usa.
const { contextBridge, ipcRenderer } = require('electron')

const listen = (channel, cb) => {
  const handler = (_e, value) => cb(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('aniradar', {
  desktop: true,
  platform: 'windows',
  helperUrl: ipcRenderer.sendSync('helper-url'),
  mpv: {
    status: () => ipcRenderer.invoke('mpv:status'),
    choose: () => ipcRenderer.invoke('mpv:choose'),
    prepare: (session) => ipcRenderer.invoke('mpv:prepare', session),
    play: (opts) => ipcRenderer.invoke('mpv:play', opts),
    parts: (info) => ipcRenderer.invoke('mpv:parts', info),
    stop: () => ipcRenderer.invoke('mpv:stop'),
    show: () => ipcRenderer.invoke('mpv:show'),
    onEvent: (cb) => listen('mpv:event', cb),
  },
  updates: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    onState: (cb) => listen('update:state', cb),
  },
  // só a janela do player usa
  player: {
    session: () => ipcRenderer.invoke('player:session'),
    command: (cmd) => ipcRenderer.invoke('player:command', cmd),
    close: () => ipcRenderer.invoke('player:close'),
    next: () => ipcRenderer.invoke('player:next'),
    window: (action) => ipcRenderer.invoke('player:window', action),
    onSession: (cb) => listen('player:session', cb),
    onState: (cb) => listen('player:state', cb),
    onParts: (cb) => listen('player:parts', cb),
    onEvent: (cb) => listen('player:event', cb),
    onWindow: (cb) => listen('player:window', cb),
  },
  // "Assistir com amigos": o player abre e encerra; a janela do app anota o endereço na conta
  party: {
    state: () => ipcRenderer.invoke('party:state'),
    start: () => ipcRenderer.invoke('party:start'),
    stop: () => ipcRenderer.invoke('party:stop'),
    copy: () => ipcRenderer.invoke('party:copy'),
    answer: (number, ok) => ipcRenderer.invoke('party:answer', number, ok),
    fixed: (ok) => ipcRenderer.invoke('party:fixed', ok),
    onState: (cb) => listen('party:state', cb),
  },
})

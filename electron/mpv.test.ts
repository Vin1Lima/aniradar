// @vitest-environment node
import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import type net from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHECK_MS, MpvController, STATE_INTERVAL_MS, dubSubtitle, findMpv, mpvArgs, parseTracks, spawnMpv } from './mpv'
import type { MpvEvent } from './mpv'

describe('mpvArgs', () => {
  it('não entrega endereços de add-ons ao yt-dlp', () => {
    expect(mpvArgs({ url: 'https://exemplo.com/v', title: 't' }, 'p')).toContain('--ytdl=no')
  })

  it('não escreve no terminal: ninguém lê, e o mpv para quando o espaço enche', () => {
    expect(mpvArgs({ url: 'u', title: 't' }, 'p')).toContain('--terminal=no')
  })

  it('passa canal, título, legendas extras e o endereço por último', () => {
    const args = mpvArgs(
      { url: 'http://127.0.0.1:5000/stream/abc/1', title: 'Frieren — Ep 2', subFiles: ['http://x/stream/abc/3'] },
      '\\\\.\\pipe\\teste',
    )
    expect(args[0]).toBe('--input-ipc-server=\\\\.\\pipe\\teste')
    expect(args).toContain('--force-media-title=Frieren — Ep 2')
    expect(args).toContain('--sub-file=http://x/stream/abc/3')
    expect(args.slice(-2)).toEqual(['--', 'http://127.0.0.1:5000/stream/abc/1'])
    expect(args).toContain('--keep-open=no')
  })

  it('dentro da janela do player: desenha nela e deixa mouse e teclado com a tela', () => {
    const args = mpvArgs({ url: 'u', title: 't', wid: '12345', start: 754.8 }, 'p')
    expect(args).toEqual(
      expect.arrayContaining([
        '--wid=12345',
        '--input-cursor-passthrough=yes',
        '--no-input-default-bindings',
        '--keep-open=yes',
        '--start=754',
        '--cache=yes',
      ]),
    )
    expect(args.some((a) => a.startsWith('--title='))).toBe(false)
  })
})

describe('mpvArgs com "Preferir dublado"', () => {
  it('começa no áudio em português (a legenda se decide depois de ver as faixas)', () => {
    const args = mpvArgs({ url: 'u', title: 't', dub: true }, 'p')
    expect(args).toContain('--alang=pt-BR,pob,ptbr,pt,por')
    // opção que não existe em mpv antigo: o mpv recusaria abrir
    expect(args.some((a) => a.startsWith('--subs-with-matching-audio'))).toBe(false)
    expect(args.slice(-2)).toEqual(['--', 'u'])
  })
})

describe('dubSubtitle', () => {
  const audio = (lang: string, selected = true) => ({ id: 1, type: 'audio' as const, lang, selected, external: false })
  const sub = (id: number, lang: string, extra: { forced?: boolean; selected?: boolean } = {}) => ({
    id,
    type: 'sub' as const,
    lang,
    selected: false,
    external: false,
    ...extra,
  })

  it('áudio em português: fica só a legenda forçada em português, ou nenhuma', () => {
    expect(dubSubtitle([audio('por'), sub(2, 'por', { selected: true }), sub(3, 'por', { forced: true }), sub(4, 'eng')])).toBe(3)
    expect(dubSubtitle([audio('pt-BR'), sub(2, 'pt', { selected: true }), sub(4, 'eng')])).toBe('no')
    expect(dubSubtitle([audio('pob'), sub(4, 'eng', { selected: true })])).toBe('no')
  })

  it('áudio em outra língua, ou ainda sem áudio escolhido: deixa como está', () => {
    expect(dubSubtitle([audio('jpn'), audio('por', false), sub(2, 'por', { selected: true })])).toBeNull()
    expect(dubSubtitle([audio('por', false)])).toBeNull()
  })

  it('desligado, nada muda', () => {
    const args = mpvArgs({ url: 'u', title: 't' }, 'p')
    expect(args.some((a) => a.startsWith('--alang') || a.startsWith('--subs-with-matching-audio'))).toBe(false)
  })
})

describe('parseTracks', () => {
  it('fica só com faixas válidas', () => {
    expect(
      parseTracks([
        { id: 1, type: 'video', codec: 'hevc', selected: true },
        { id: 1, type: 'audio', lang: 'jpn', title: 'Japonês', codec: 'opus', selected: true },
        { id: 2, type: 'sub', lang: 'por', codec: 'ass', selected: false, external: true },
        { id: 'x', type: 'sub' },
        null,
      ]),
    ).toEqual([
      { id: 1, type: 'video', codec: 'hevc', selected: true, external: false, title: undefined, lang: undefined },
      { id: 1, type: 'audio', lang: 'jpn', title: 'Japonês', codec: 'opus', selected: true, external: false },
      { id: 2, type: 'sub', lang: 'por', codec: 'ass', selected: false, external: true, title: undefined },
    ])
    expect(parseTracks('nada')).toEqual([])
  })
})

describe('findMpv', () => {
  const base = { listDir: () => [] as string[] }
  it('prefere o caminho salvo', () => {
    expect(findMpv({ ...base, env: {}, saved: 'D:\\mpv\\mpv.exe', exists: () => true })).toBe('D:\\mpv\\mpv.exe')
  })
  it('acha no PATH', () => {
    const exists = (f: string) => f === 'C:\\tools\\mpv.exe'
    expect(findMpv({ ...base, env: { PATH: 'C:\\Windows;C:\\tools' }, exists })).toBe('C:\\tools\\mpv.exe')
  })
  it('acha o pacote do winget', () => {
    const local = 'C:\\Users\\a\\AppData\\Local'
    const pkg = `${local}\\Microsoft\\WinGet\\Packages\\shinchiro.mpv_Microsoft.Winget.Source_8wekyb3d8bbwe\\mpv.exe`
    expect(
      findMpv({
        env: { LOCALAPPDATA: local },
        listDir: () => ['outro', 'shinchiro.mpv_Microsoft.Winget.Source_8wekyb3d8bbwe'],
        exists: (f) => f === pkg,
      }),
    ).toBe(pkg)
  })
  it('acha a instalação do winget em Arquivos de Programas', () => {
    const exe = 'C:\\Program Files\\MPV Player\\mpv.exe'
    expect(findMpv({ ...base, env: { ProgramFiles: 'C:\\Program Files' }, exists: (f) => f === exe })).toBe(exe)
  })
  it('usa o que veio com o ViStream antes dos instalados no PC, mas depois do escolhido pela pessoa', () => {
    const bundled = 'C:\\ViStream\\resources\\programas\\mpv.exe'
    const env = { PATH: 'C:\\tools', ProgramFiles: 'C:\\Program Files' }
    expect(findMpv({ ...base, env, bundled, exists: () => true })).toBe(bundled)
    expect(findMpv({ ...base, env, bundled, saved: 'D:\\mpv\\mpv.exe', exists: () => true })).toBe('D:\\mpv\\mpv.exe')
    // o antivírus pode ter apagado: vale o do PC
    expect(findMpv({ ...base, env, bundled, exists: (f) => f !== bundled })).toBe('C:\\tools\\mpv.exe')
  })
  it('sem mpv devolve null', () => {
    expect(findMpv({ ...base, env: { PATH: 'C:\\x' }, exists: () => false })).toBeNull()
  })
})

class FakeSocket extends EventEmitter {
  written: string[] = []
  setEncoding() {
    return this
  }
  write(s: string) {
    this.written.push(s)
    return true
  }
  destroy() {
    return this
  }
}

class FakeProc extends EventEmitter {
  exitCode: number | null = null
  kill = vi.fn()
}

const line = (o: unknown) => JSON.stringify(o) + '\n'

describe('MpvController', () => {
  afterEach(() => vi.useRealTimers())

  function setup() {
    vi.useFakeTimers()
    const events: MpvEvent[] = []
    const proc = new FakeProc()
    const socket = new FakeSocket()
    const spawnFn = vi.fn(() => proc as unknown as ChildProcess)
    const ctl = new MpvController((e) => events.push(e), spawnFn, () => socket as unknown as net.Socket)
    return { events, proc, socket, spawnFn, ctl }
  }

  it('com "Preferir dublado" e áudio em português, tira a legenda uma vez, ao ver as faixas', () => {
    const { socket, ctl } = setup()
    ctl.play('C:\\mpv.exe', { url: 'u', title: 'Ep 1', dub: true })
    socket.emit('connect')
    const tracks = [
      { id: 1, type: 'audio', lang: 'por', selected: true },
      { id: 2, type: 'sub', lang: 'por', selected: true },
      { id: 3, type: 'sub', lang: 'eng', selected: false },
    ]
    socket.emit('data', line({ event: 'property-change', name: 'track-list', data: tracks }))
    socket.emit('data', line({ event: 'property-change', name: 'track-list', data: tracks }))
    const sid = socket.written.filter((w) => w.includes('"sid"'))
    expect(sid).toEqual([JSON.stringify({ command: ['set_property', 'sid', 'no'] }) + '\n'])
  })

  it('sem a opção, não mexe na legenda', () => {
    const { socket, ctl } = setup()
    ctl.play('C:\\mpv.exe', { url: 'u', title: 'Ep 1' })
    socket.emit('connect')
    socket.emit('data', line({ event: 'property-change', name: 'track-list', data: [{ id: 1, type: 'audio', lang: 'por', selected: true }] }))
    expect(socket.written.some((w) => w.includes('"sid"'))).toBe(false)
  })

  it('acompanha o estado e avisa quando o vídeo aparece', () => {
    const { events, socket, spawnFn, ctl } = setup()
    ctl.play('C:\\mpv.exe', { url: 'http://h/stream/a/0', title: 'Ep 1', wid: '9' })
    expect(spawnFn).toHaveBeenCalledWith('C:\\mpv.exe', expect.arrayContaining(['http://h/stream/a/0', '--wid=9']))

    socket.emit('connect')
    expect(socket.written.filter((w) => w.includes('observe_property')).length).toBeGreaterThan(10)
    socket.emit('data', line({ event: 'property-change', name: 'duration', data: 1440 }))
    socket.emit('data', line({ event: 'property-change', name: 'track-list', data: [{ id: 2, type: 'sub', selected: false }] }))
    // o estado sai junto, não a cada mudança
    expect(events).toEqual([])
    vi.advanceTimersByTime(STATE_INTERVAL_MS)
    expect(events).toHaveLength(1)
    const first = events[0]
    expect(first.type === 'state' && first.state.duration).toBe(1440)
    expect(first.type === 'state' && first.state.tracks[0].id).toBe(2)

    // a janela pronta não conta: só quando o mpv começa a tocar
    socket.emit('data', line({ event: 'property-change', name: 'vo-configured', data: true }))
    expect(events.some((e) => e.type === 'started')).toBe(false)
    socket.emit('data', line({ event: 'playback-restart' }))
    expect(events.at(-1)).toEqual({ type: 'started' })
    socket.emit('data', line({ event: 'playback-restart' }))
    expect(events.filter((e) => e.type === 'started')).toHaveLength(1)
    expect(ctl.playing).toBe(true)
  })

  it('numa janela do próprio mpv (sem wid), ele fechando é a pessoa fechando o player', () => {
    const { events, proc, socket, spawnFn, ctl } = setup()
    ctl.play('C:\\mpv.exe', { url: 'u', title: 'Ep 1' })
    socket.emit('connect')
    socket.emit('data', line({ event: 'playback-restart' }))
    proc.emit('exit', 0)
    expect(events.at(-1)).toEqual({ type: 'closed' })
    expect(ctl.playing).toBe(false)
    expect(spawnFn).toHaveBeenCalledTimes(1)
  })

  it('manda os comandos da tela e ignora os inválidos', () => {
    const { socket, ctl } = setup()
    ctl.play('mpv', { url: 'u', title: 't' })
    socket.emit('connect')
    const before = socket.written.length
    ctl.command({ type: 'track', kind: 'sub', id: 2 })
    ctl.command({ type: 'track', kind: 'sub', id: null })
    ctl.command({ type: 'seek', to: Number.NaN })
    ctl.command({ type: 'seek-by', by: -10 })
    expect(socket.written.slice(before)).toEqual([
      '{"command":["set_property","sid",2]}\n',
      '{"command":["set_property","sid","no"]}\n',
      '{"command":["seek",-10,"relative+exact"]}\n',
    ])
  })

  it('erro ao abrir o arquivo vira aviso', () => {
    const { events, socket, ctl } = setup()
    ctl.play('mpv', { url: 'u', title: 't' })
    socket.emit('connect')
    socket.emit('data', line({ event: 'end-file', reason: 'error', file_error: 'loading failed' }))
    expect(events.at(-1)).toEqual({ type: 'error', message: 'O mpv não conseguiu abrir este vídeo (loading failed).' })
  })

  it('depois de um erro, o fim do mpv não parece o usuário fechando o player', () => {
    const { events, proc, socket, ctl } = setup()
    ctl.play('mpv', { url: 'u', title: 't', wid: '9' })
    socket.emit('connect')
    socket.emit('data', line({ event: 'end-file', reason: 'error', file_error: 'loading failed' }))
    proc.emit('exit', 2)
    expect(events.filter((e) => e.type === 'error')).toHaveLength(1)
    expect(events.some((e) => e.type === 'closed')).toBe(false)
    expect(ctl.playing).toBe(false)
  })

  it('o mpv que some antes de o vídeo começar é um erro', () => {
    const { events, proc, ctl } = setup()
    ctl.play('mpv', { url: 'u', title: 't', wid: '9' })
    proc.emit('exit', 1)
    expect(events.at(-1)).toEqual({ type: 'error', message: 'O mpv fechou antes de o vídeo começar.' })
  })

  it('vídeo que abriu antes de o canal ligar também avisa que começou, uma vez só', () => {
    const { socket, ctl, events } = setup()
    ctl.play('mpv', { url: 'u', title: 'Ep 1', wid: '9' })
    socket.emit('connect')
    expect(socket.written.join('')).toContain('"seeking"')
    socket.emit('data', line({ event: 'property-change', name: 'seeking', data: true }))
    expect(events.filter((e) => e.type === 'started')).toEqual([])
    socket.emit('data', line({ event: 'property-change', name: 'seeking', data: false }))
    expect(events.filter((e) => e.type === 'started')).toHaveLength(1)
    socket.emit('data', line({ event: 'playback-restart' }))
    expect(events.filter((e) => e.type === 'started')).toHaveLength(1)
    expect(ctl.current.started).toBe(true)
  })

  describe('aparência da legenda', () => {
    const sent = (socket: FakeSocket) => socket.written.map((w) => JSON.parse(w).command as unknown[]).filter((c) => String(c[1]).startsWith('sub-'))

    it('sem escolha, não mexe em nada', () => {
      const { ctl, socket, spawnFn } = setup()
      ctl.play('mpv', { url: 'u', title: 't', sub: {} })
      socket.emit('connect')
      expect(sent(socket)).toEqual([])
      expect((spawnFn.mock.calls as unknown as [string, string[]][])[0][1].some((a) => /^--sub-(scale|color|pos)/.test(a))).toBe(false)
    })

    it('abre com a aparência escolhida', () => {
      const { ctl, socket } = setup()
      ctl.play('mpv', { url: 'u', title: 't', sub: { size: 'large' } })
      socket.emit('connect')
      expect(sent(socket)).toContainEqual(['set_property', 'sub-scale', 1.3])
    })

    it('mudar no meio manda as propriedades, só com valores que existem', () => {
      const { ctl, socket } = setup()
      ctl.play('mpv', { url: 'u', title: 't' })
      socket.emit('connect')
      ctl.command({ type: 'sub-style', style: { color: 'yellow', size: 'x; quit' } as never })
      expect(sent(socket)).toContainEqual(['set_property', 'sub-color', '#FFFFE94A'])
      expect(sent(socket)).toContainEqual(['set_property', 'sub-scale', 1])
    })

    it('trocar o "estilo próprio" no meio escolhe a mesma legenda de novo: o mpv perde a fala que está na tela', () => {
      const { ctl, socket } = setup()
      ctl.play('mpv', { url: 'u', title: 't' })
      socket.emit('connect')
      socket.emit('data', line({ event: 'property-change', name: 'track-list', data: [{ id: 4, type: 'sub', selected: true }] }))
      const sids = () => socket.written.map((w) => JSON.parse(w).command as unknown[]).filter((c) => c[1] === 'sid').map((c) => c[2])
      ctl.command({ type: 'sub-style', style: { size: 'large' } })
      expect(sids()).toEqual([])
      ctl.command({ type: 'sub-style', style: { size: 'large', force: true } })
      expect(sids()).toEqual(['no', 4])
      ctl.command({ type: 'sub-style', style: { force: true } })
      expect(sids()).toEqual(['no', 4])
      ctl.command({ type: 'sub-style', style: {} })
      expect(sids()).toEqual(['no', 4, 'no', 4])
    })

    it('reaberto depois de travar, mantém a aparência', () => {
      const { ctl, socket, spawnFn } = setup()
      ctl.play('mpv', { url: 'u', title: 't', wid: '9' })
      socket.emit('connect')
      socket.emit('data', line({ event: 'playback-restart' }))
      ctl.command({ type: 'sub-style', style: { raised: true } })
      vi.advanceTimersByTime(CHECK_MS * 4)
      expect(spawnFn).toHaveBeenCalledTimes(2)
      socket.written = []
      socket.emit('connect')
      expect(sent(socket)).toContainEqual(['set_property', 'sub-pos', 88])
    })
  })

  describe('imagem em tela larga', () => {
    const sent = (socket: FakeSocket, name: string) =>
      socket.written.map((w) => JSON.parse(w).command as unknown[]).filter((c) => c[0] === 'set_property' && c[1] === name).map((c) => c[2])
    const view = (socket: FakeSocket, w: number, h: number, aspect: number) => {
      socket.emit('data', line({ event: 'property-change', name: 'osd-dimensions', data: { w, h } }))
      socket.emit('data', line({ event: 'property-change', name: 'video-out-params/aspect', data: aspect }))
    }

    it('amplia conforme a tela e o vídeo, e refaz a conta quando a janela muda', () => {
      const { ctl, socket } = setup()
      ctl.play('mpv', { url: 'u', title: 't', fit: 'fill' })
      socket.emit('connect')
      expect(sent(socket, 'panscan')).toEqual([])
      view(socket, 3440, 1440, 16 / 9)
      expect(sent(socket, 'panscan')).toEqual([1])
      // sem isto a fala das legendas de anime (ASS) ficaria na parte cortada
      expect(sent(socket, 'sub-ass-force-margins')).toEqual([true])
      expect(ctl.current.bars).toBe(true)
      view(socket, 1920, 1080, 16 / 9)
      expect(sent(socket, 'panscan')).toEqual([1, 0])
      expect(sent(socket, 'sub-ass-force-margins')).toEqual([true, false])
      expect(ctl.current.bars).toBe(false)
    })

    it('sem escolha, não mexe em nada; escolhida no meio, continua se o mpv for reaberto', () => {
      const { ctl, socket, spawnFn } = setup()
      ctl.play('mpv', { url: 'u', title: 't', wid: '9' })
      socket.emit('connect')
      socket.emit('data', line({ event: 'playback-restart' }))
      view(socket, 3440, 1440, 16 / 9)
      expect(sent(socket, 'panscan')).toEqual([])
      ctl.command({ type: 'fit', value: 'wide' })
      expect(sent(socket, 'panscan')).toEqual([0.5])
      vi.advanceTimersByTime(CHECK_MS * 4)
      expect(spawnFn).toHaveBeenCalledTimes(2)
      socket.written = []
      socket.emit('connect')
      view(socket, 3440, 1440, 16 / 9)
      expect(sent(socket, 'panscan')).toEqual([0.5])
    })

    it('vídeo sem imagem, ou medida que não faz sentido: ignora', () => {
      const { ctl, socket } = setup()
      ctl.play('mpv', { url: 'u', title: 't', fit: 'fill' })
      socket.emit('connect')
      socket.emit('data', line({ event: 'property-change', name: 'osd-dimensions', data: { w: 0, h: 0 } }))
      socket.emit('data', line({ event: 'property-change', name: 'video-out-params/aspect', data: null }))
      expect(sent(socket, 'panscan')).toEqual([])
    })
  })

  describe('o mpv parou de responder no meio do vídeo', () => {
    const opts = { url: 'u1', title: 'Ep 1', wid: '9', dub: true, subFiles: ['s1'] }
    const playing = () => {
      const s = setup()
      s.ctl.play('mpv', opts)
      s.socket.emit('connect')
      s.socket.emit('data', line({ event: 'playback-restart' }))
      s.socket.emit('data', line({ event: 'property-change', name: 'volume', data: 45 }))
      s.socket.emit('data', line({ event: 'property-change', name: 'time-pos', data: 679.4 }))
      s.socket.emit('data', line({
        event: 'property-change',
        name: 'track-list',
        data: [
          { id: 1, type: 'audio', lang: 'eng', selected: false },
          { id: 2, type: 'audio', lang: 'por', selected: true },
          { id: 4, type: 'sub', lang: 'por', selected: true },
        ],
      }))
      return s
    }
    const errors = (events: MpvEvent[]) => events.filter((e) => e.type === 'error' || e.type === 'closed')

    it('reabre sozinho no mesmo ponto, com o mesmo áudio, legenda e volume', () => {
      const { ctl, proc, spawnFn, events } = playing()
      vi.advanceTimersByTime(CHECK_MS * 4)
      expect(proc.kill).toHaveBeenCalled()
      expect(spawnFn).toHaveBeenCalledTimes(2)
      const args = (spawnFn.mock.calls as unknown as [string, string[]][])[1][1]
      expect(args).toEqual(expect.arrayContaining(['--start=679', '--aid=2', '--sid=4', '--volume=45', '--wid=9', '--sub-file=s1']))
      expect(args.at(-1)).toBe('u1')
      expect(errors(events)).toEqual([])
      // a tela mostra que está abrindo, no tempo certo
      expect(ctl.current).toMatchObject({ started: false, time: 679.4 })
    })

    it('sem a lista de faixas ainda, reabre deixando o mpv escolher áudio e legenda', () => {
      const { ctl, socket, spawnFn } = setup()
      ctl.play('mpv', { url: 'u1', title: 'Ep 1', wid: '9' })
      socket.emit('connect')
      socket.emit('data', line({ event: 'playback-restart' }))
      vi.advanceTimersByTime(CHECK_MS * 4)
      const args = (spawnFn.mock.calls as unknown as [string, string[]][])[1][1]
      expect(args.filter((a) => /^--(aid|sid)=/.test(a))).toEqual([])
    })

    it('mpv pausado ou esperando dados responde: não mexe nele', () => {
      const { socket, spawnFn, proc } = playing()
      for (let i = 0; i < 20; i++) {
        vi.advanceTimersByTime(CHECK_MS)
        socket.emit('data', line({ data: 1, request_id: 1, error: 'success' }))
      }
      expect(spawnFn).toHaveBeenCalledTimes(1)
      expect(proc.kill).not.toHaveBeenCalled()
    })

    it('para de novo logo em seguida: avisa em vez de reabrir para sempre', () => {
      const { socket, spawnFn, events } = playing()
      vi.advanceTimersByTime(CHECK_MS * 4)
      socket.emit('connect')
      socket.emit('data', line({ event: 'playback-restart' }))
      vi.advanceTimersByTime(CHECK_MS * 4)
      expect(spawnFn).toHaveBeenCalledTimes(2)
      expect(errors(events)).toEqual([{ type: 'error', message: expect.stringContaining('parou de responder') }])
    })

    it('fechar o player acaba com a vigia', () => {
      const { ctl, spawnFn } = playing()
      ctl.stop()
      vi.advanceTimersByTime(CHECK_MS * 10)
      expect(spawnFn).toHaveBeenCalledTimes(1)
    })
  })

  describe('o mpv fechou sozinho no meio do vídeo (dentro do player do app)', () => {
    const playing = () => {
      const s = setup()
      s.ctl.play('mpv', { url: 'u1', title: 'Ep 1', wid: '9', subFiles: ['s1'] })
      s.socket.emit('connect')
      s.socket.emit('data', line({ event: 'playback-restart' }))
      s.socket.emit('data', line({ event: 'property-change', name: 'duration', data: 1440 }))
      s.socket.emit('data', line({ event: 'property-change', name: 'time-pos', data: 679.4 }))
      s.socket.emit('data', line({
        event: 'property-change',
        name: 'track-list',
        data: [
          { id: 2, type: 'audio', lang: 'por', selected: true },
          { id: 4, type: 'sub', lang: 'por', selected: true },
        ],
      }))
      return s
    }
    const restarted = (s: ReturnType<typeof setup>) => {
      s.socket.emit('connect')
      s.socket.emit('data', line({ event: 'playback-restart' }))
    }
    const told = (events: MpvEvent[]) => events.filter((e) => e.type === 'error' || e.type === 'closed')
    // o relógio anda sem a vigia do mpv travado disparar: aqui ele responde, só fecha
    const later = (ms: number) => vi.setSystemTime(Date.now() + ms)

    it('não é a pessoa fechando: reabre sozinho no mesmo ponto, com o mesmo áudio e legenda', () => {
      const { ctl, proc, spawnFn, events } = playing()
      proc.emit('exit', 1)
      expect(spawnFn).toHaveBeenCalledTimes(2)
      const args = (spawnFn.mock.calls as unknown as [string, string[]][])[1][1]
      expect(args).toEqual(expect.arrayContaining(['--start=679', '--aid=2', '--sid=4', '--wid=9', '--sub-file=s1']))
      expect(args.at(-1)).toBe('u1')
      expect(told(events)).toEqual([])
      expect(ctl.playing).toBe(true)
      // a tela mostra que está abrindo, no tempo certo
      expect(ctl.current).toMatchObject({ started: false, time: 679.4, duration: 1440 })
      expect(events.at(-1)).toMatchObject({ type: 'state', state: { started: false, time: 679.4 } })
    })

    it('fecha de novo logo em seguida: avisa com um erro, em vez de sumir ou reabrir para sempre', () => {
      const s = playing()
      s.proc.emit('exit', 1)
      restarted(s)
      later(20_000)
      s.proc.emit('exit', 1)
      expect(s.spawnFn).toHaveBeenCalledTimes(2)
      expect(told(s.events)).toEqual([{ type: 'error', message: expect.stringContaining('fechou sozinho') }])
      expect(s.ctl.playing).toBe(false)
    })

    it('fecha de novo bem depois: é outro problema, reabre outra vez', () => {
      const s = playing()
      s.proc.emit('exit', 1)
      restarted(s)
      later(5 * 60_000)
      s.proc.emit('exit', 1)
      expect(s.spawnFn).toHaveBeenCalledTimes(3)
      expect(told(s.events)).toEqual([])
    })

    it('travar e depois fechar sozinho logo em seguida também para de insistir', () => {
      const s = playing()
      vi.advanceTimersByTime(CHECK_MS * 4)
      expect(s.spawnFn).toHaveBeenCalledTimes(2)
      restarted(s)
      s.proc.emit('exit', 1)
      expect(s.spawnFn).toHaveBeenCalledTimes(2)
      expect(told(s.events)).toEqual([{ type: 'error', message: expect.stringContaining('fechou sozinho') }])
    })

    it('reaberto, fecha antes de o vídeo voltar: avisa', () => {
      const s = playing()
      s.proc.emit('exit', 1)
      s.proc.emit('exit', 1)
      expect(s.spawnFn).toHaveBeenCalledTimes(2)
      expect(told(s.events)).toEqual([{ type: 'error', message: 'O mpv fechou antes de o vídeo começar.' }])
    })

    it('parado pelo app (Parar, fechar a janela do player): não reabre nem avisa nada', () => {
      const { ctl, proc, spawnFn, events } = playing()
      const before = events.length
      ctl.stop()
      proc.emit('exit', 0)
      vi.advanceTimersByTime(60_000)
      expect(spawnFn).toHaveBeenCalledTimes(1)
      expect(events.slice(before)).toEqual([])
      expect(ctl.playing).toBe(false)
    })
  })

  describe('o vídeo parou de chegar no meio e a pessoa pediu para tentar de novo', () => {
    const stoppedEarly = () => {
      const s = setup()
      s.ctl.play('mpv', { url: 'u1', title: 'Ep 1', wid: '9', subFiles: ['s1'] })
      s.socket.emit('connect')
      s.socket.emit('data', line({ event: 'playback-restart' }))
      s.socket.emit('data', line({ event: 'property-change', name: 'duration', data: 1440 }))
      s.socket.emit('data', line({ event: 'property-change', name: 'time-pos', data: 612.7 }))
      s.socket.emit('data', line({
        event: 'property-change',
        name: 'track-list',
        data: [
          { id: 2, type: 'audio', lang: 'por', selected: true },
          { id: 4, type: 'sub', lang: 'por', selected: true },
        ],
      }))
      // o mpv trata a fonte que caiu como fim do arquivo: para e fica pausado
      s.socket.emit('data', line({ event: 'property-change', name: 'eof-reached', data: true }))
      s.socket.emit('data', line({ event: 'property-change', name: 'pause', data: true }))
      return s
    }

    it('reabre o mesmo vídeo no ponto onde parou, tocando, com o mesmo áudio e legenda', () => {
      const { ctl, proc, spawnFn, events } = stoppedEarly()
      ctl.command({ type: 'retry' })
      expect(proc.kill).toHaveBeenCalled()
      expect(spawnFn).toHaveBeenCalledTimes(2)
      const args = (spawnFn.mock.calls as unknown as [string, string[]][])[1][1]
      expect(args).toEqual(expect.arrayContaining(['--start=612', '--aid=2', '--sid=4', '--wid=9', '--sub-file=s1']))
      expect(args.at(-1)).toBe('u1')
      // o fim do arquivo deixou o mpv pausado: de novo, ele toca
      expect(args).not.toContain('--pause=yes')
      expect(events.filter((e) => e.type === 'error' || e.type === 'closed')).toEqual([])
      // a tela volta a mostrar que está abrindo, no tempo certo
      expect(ctl.current).toMatchObject({ started: false, ended: false, time: 612.7, duration: 1440 })
      expect(events.at(-1)).toMatchObject({ type: 'state', state: { started: false, ended: false, time: 612.7 } })
    })

    it('dá para tentar quantas vezes quiser: não é o mpv travando', () => {
      const { ctl, socket, spawnFn, events } = stoppedEarly()
      ctl.command({ type: 'retry' })
      socket.emit('connect')
      socket.emit('data', line({ event: 'playback-restart' }))
      ctl.command({ type: 'retry' })
      expect(spawnFn).toHaveBeenCalledTimes(3)
      expect(events.some((e) => e.type === 'error')).toBe(false)
    })

    it('sem vídeo aberto, não faz nada', () => {
      const { ctl, spawnFn } = setup()
      ctl.command({ type: 'retry' })
      expect(spawnFn).not.toHaveBeenCalled()
    })
  })

  it('depois de parar não sobra nada do vídeo que passou: o próximo não abre no fim nem no meio', () => {
    const { socket, ctl } = setup()
    ctl.play('mpv', { url: 'u1', title: 'Ep 5' })
    socket.emit('connect')
    socket.emit('data', line({ event: 'property-change', name: 'volume', data: 45 }))
    socket.emit('data', line({ event: 'property-change', name: 'duration', data: 1440 }))
    socket.emit('data', line({ event: 'property-change', name: 'time-pos', data: 1440 }))
    socket.emit('data', line({ event: 'playback-restart' }))
    socket.emit('data', line({ event: 'property-change', name: 'eof-reached', data: true }))
    expect(ctl.current).toMatchObject({ started: true, ended: true })
    ctl.stop()
    expect(ctl.current).toMatchObject({ started: false, ended: false, time: 0, duration: null, volume: 45 })
  })

  it('volume, mudo e velocidade seguem para o próximo vídeo', () => {
    const { socket, spawnFn, ctl } = setup()
    ctl.play('mpv', { url: 'u1', title: 'Ep 1' })
    expect(spawnFn).toHaveBeenLastCalledWith('mpv', expect.not.arrayContaining([expect.stringMatching(/^--(volume|mute|speed)=/)]))
    socket.emit('connect')
    socket.emit('data', line({ event: 'property-change', name: 'volume', data: 45 }))
    socket.emit('data', line({ event: 'property-change', name: 'mute', data: true }))
    socket.emit('data', line({ event: 'property-change', name: 'speed', data: 1.5 }))
    socket.emit('data', line({ event: 'property-change', name: 'time-pos', data: 700 }))
    ctl.play('mpv', { url: 'u2', title: 'Ep 2' })
    expect(spawnFn).toHaveBeenLastCalledWith('mpv', expect.arrayContaining(['--volume=45', '--mute=yes', '--speed=1.5']))
    expect(ctl.current).toMatchObject({ volume: 45, muted: true, speed: 1.5, time: 0 })
    // fechou o player: outro filme começa na velocidade normal, com o mesmo volume
    ctl.stop()
    ctl.resetSpeed()
    ctl.play('mpv', { url: 'u3', title: 'Duna' })
    expect(ctl.current).toMatchObject({ volume: 45, speed: 1 })
  })

  it('parar não manda "closed" do mpv antigo', () => {
    const events: MpvEvent[] = []
    const proc = new FakeProc()
    const ctl = new MpvController(
      (e) => events.push(e),
      () => proc as unknown as ChildProcess,
      () => new FakeSocket() as unknown as net.Socket,
    )
    ctl.play('mpv', { url: 'u', title: 't' })
    ctl.stop()
    proc.emit('exit', 0)
    expect(events).toEqual([])
  })
})

it('programa que escreve muito não trava por falta de quem leia', async () => {
  const proc = spawnMpv(process.execPath, ['-e', "require('fs').writeSync(1, 'x'.repeat(400000))"])
  const ended = await Promise.race([
    new Promise((r) => proc.on('exit', () => r('terminou'))),
    new Promise((r) => setTimeout(() => r('travou'), 4000)),
  ])
  proc.kill()
  expect(ended).toBe('terminou')
}, 10_000)

describe('identificação do player', () => {
  it('manda ao servidor do vídeo como se apresentar e de que página veio, só quando pedido', async () => {
    const { mpvArgs } = await import('./mpv.ts')
    const plain = mpvArgs({ url: 'https://v.test/a.mp4', title: 'Ep 1' }, 'p')
    expect(plain.some((a) => a.startsWith('--user-agent=') || a.startsWith('--referrer='))).toBe(false)
    const args = mpvArgs({ url: 'https://v.test/a.mp4', title: 'Ep 1', userAgent: 'ViStream', referer: 'https://site.test/' }, 'p')
    expect(args).toContain('--user-agent=ViStream')
    expect(args).toContain('--referrer=https://site.test/')
    // as opções vêm antes do "--": depois dele o mpv só lê endereços
    expect(args.indexOf('--user-agent=ViStream')).toBeLessThan(args.indexOf('--'))
  })
})

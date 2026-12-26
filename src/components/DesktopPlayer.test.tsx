import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopBridge, MpvEvent } from '../lib/desktop'
import type { TorrentInfo } from '../lib/helper'

const helper = vi.hoisted(() => ({
  torrentInfo: vi.fn<(hash: string) => Promise<TorrentInfo>>(),
}))
vi.mock('../lib/helper', () => ({
  ...helper,
  streamUrl: (hash: string, index: number) => `http://h/stream/${hash}/${index}`,
}))

import DesktopPlayer, { pickFiles } from './DesktopPlayer'

const HASH = 'a'.repeat(40)
const file = (index: number, name: string, isVideo: boolean, length = 100) => ({
  index,
  name,
  length,
  progress: 0.25,
  isVideo,
})

let emit: (ev: MpvEvent) => void = () => {}
let bridge: DesktopBridge

function makeBridge(found = true): DesktopBridge {
  return {
    desktop: true,
    helperUrl: 'http://h',
    mpv: {
      status: vi.fn(async () => ({ found, path: found ? 'C:\\mpv.exe' : null })),
      choose: vi.fn(async () => ({ found: true, path: 'D:\\mpv.exe' })),
      prepare: vi.fn(async () => {}),
      play: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      show: vi.fn(async () => {}),
      onEvent: vi.fn((cb: (ev: MpvEvent) => void) => {
        emit = cb
        return () => {}
      }),
    },
    player: {} as DesktopBridge['player'],
  }
}

const info = (files: ReturnType<typeof file>[]): TorrentInfo => ({
  infoHash: HASH,
  name: 'Pacote',
  ready: true,
  progress: 0.1,
  numPeers: 7,
  downloadSpeed: 2048,
  uploadSpeed: 0,
  files,
})

beforeEach(() => {
  localStorage.clear()
  bridge = makeBridge()
  window.aniradar = bridge
  helper.torrentInfo.mockReset()
})
afterEach(() => {
  delete window.aniradar
})

describe('pickFiles', () => {
  it('usa o arquivo indicado pelo add-on e só as legendas dele', () => {
    const files = [
      file(0, 'S1/Ep01.mkv', true, 500),
      file(1, 'S1/Ep02.mkv', true, 400),
      file(2, 'S1/Ep02.pt-BR.ass', false),
      file(3, 'S1/Ep01.pt-BR.ass', false),
    ]
    const { video, subs } = pickFiles(files, 1)
    expect(video?.index).toBe(1)
    expect(subs.map((s) => s.index)).toEqual([2])
  })
  it('sem indicação fica com o maior vídeo e, sendo o único, com todas as legendas', () => {
    const { video, subs } = pickFiles([file(0, 'ep.mkv', true), file(1, 'subs/pt.srt', false), file(2, 'capa.jpg', false)])
    expect(video?.index).toBe(0)
    expect(subs.map((s) => s.index)).toEqual([1])
  })
  it('pacote sem indicação: abre o que o episódio escolhe, não o maior; se ele não acha, o maior', () => {
    const files = [file(0, 'Bleach - 001.mkv', true, 500), file(1, 'Bleach - 002.mkv', true, 900)]
    expect(pickFiles(files, undefined, (v) => v[0]).video?.index).toBe(0)
    expect(pickFiles(files, 1, (v) => v[0]).video?.index).toBe(1)
    expect(pickFiles(files, undefined, () => null).video?.index).toBe(1)
  })
  it('sem vídeo devolve null', () => {
    expect(pickFiles([file(0, 'leia.txt', false)]).video).toBeNull()
  })
})

it('espera o torrent e abre no player com as legendas soltas; fechar o player encerra', async () => {
  helper.torrentInfo.mockResolvedValue(info([file(0, 'Ep02.mkv', true), file(1, 'Ep02.ass', false)]))
  const onStop = vi.fn()
  render(<DesktopPlayer title="Frieren — Ep 2" infoHash={HASH} onStop={onStop} detail="Nyaa · [SubsPlease] Frieren 02" />)
  // o player abre logo, antes do torrent estar pronto
  await waitFor(() =>
    expect(bridge.mpv.prepare).toHaveBeenCalledWith({
      title: 'Frieren — Ep 2',
      infoHash: HASH,
      resumeKey: 'Frieren — Ep 2',
      detail: 'Nyaa · [SubsPlease] Frieren 02',
      notice: undefined,
    }),
  )

  await waitFor(() =>
    expect(bridge.mpv.play).toHaveBeenCalledWith({
      url: `http://h/stream/${HASH}/0`,
      subFiles: [`http://h/stream/${HASH}/1`],
      title: 'Frieren — Ep 2',
      infoHash: HASH,
      resumeKey: 'Frieren — Ep 2',
    }),
  )
  expect(screen.getByText(/25% · 7 peers · 2 KB\/s/)).toBeInTheDocument()
  expect(screen.getByText('Abrindo o player…')).toBeInTheDocument()

  act(() => emit({ type: 'started' }))
  expect(screen.getByText('Tocando no player.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Mostrar o player' }))
  expect(bridge.mpv.show).toHaveBeenCalled()

  act(() => emit({ type: 'closed' }))
  expect(onStop).toHaveBeenCalled()
})

it('continua de onde parou da última vez', async () => {
  localStorage.setItem('aniradar:resume:v1', JSON.stringify({ 'Ep 3': { time: 600, duration: 1400, at: 1 } }))
  render(<DesktopPlayer title="Ep 3" url="https://cdn.test/ep3.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalledWith(expect.objectContaining({ start: 600 })))
})

it('vídeo direto abre no mpv na hora; Parar fecha o mpv', async () => {
  const onStop = vi.fn()
  render(<DesktopPlayer title="Ep 3" url="https://cdn.test/ep3.mkv" onStop={onStop} />)
  await waitFor(() =>
    expect(bridge.mpv.play).toHaveBeenCalledWith({
      url: 'https://cdn.test/ep3.mkv',
      subFiles: [],
      title: 'Ep 3',
      infoHash: undefined,
      resumeKey: 'Ep 3',
    }),
  )
  expect(helper.torrentInfo).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Parar' }))
  expect(bridge.mpv.stop).toHaveBeenCalled()
  expect(onStop).toHaveBeenCalled()
})

it('sem o mpv que vem junto: diz o que fazer, ensina a instalar e deixa escolher o mpv.exe', async () => {
  bridge = makeBridge(false)
  window.aniradar = bridge
  render(<DesktopPlayer title="Ep 1" url="https://cdn.test/ep1.mkv" onStop={() => {}} />)
  expect(await screen.findByText('winget install shinchiro.mpv')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Instale o ViStream de novo')
  expect(screen.getByRole('alert')).toHaveTextContent('antivírus')
  expect(bridge.mpv.play).not.toHaveBeenCalled()
  expect(bridge.mpv.prepare).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Escolher o mpv.exe…' }))
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
})

it('torrent encerrado pelo ajudante avisa', async () => {
  helper.torrentInfo.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }))
  render(<DesktopPlayer title="Ep 1" infoHash={HASH} onStop={() => {}} />)
  expect(await screen.findByText(/Este torrent foi encerrado/)).toBeInTheDocument()
})

it('sair da tela fecha o mpv', async () => {
  const { unmount } = render(<DesktopPlayer title="Ep" url="https://x/ep.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  unmount()
  expect(bridge.mpv.stop).toHaveBeenCalled()
})

describe('no celular (Android)', () => {
  it('não fala do mpv: o player é o do próprio app', async () => {
    bridge = { ...makeBridge(), platform: 'android' }
    vi.mocked(bridge.mpv.play).mockRejectedValue('falhou')
    window.aniradar = bridge
    helper.torrentInfo.mockResolvedValue(info([file(0, 'ep.mkv', true)]))
    render(<DesktopPlayer title="Sintel" infoHash={HASH} onStop={() => {}} />)
    expect(await screen.findByText('Não consegui abrir o player.')).toBeInTheDocument()
    expect(screen.queryByText(/mpv/)).toBeNull()
  })
})

it('com "Preferir dublado" ligado, pede ao player o áudio em português', async () => {
  localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ ptDub: true }))
  render(<DesktopPlayer title="Ep 4" url="https://cdn.test/ep4.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalledWith(expect.objectContaining({ dub: true })))
})

it('manda ao player a imagem escolhida neste aparelho, só quando não é a normal', async () => {
  const { unmount } = render(<DesktopPlayer title="Ep 8" url="https://cdn.test/ep8.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  expect(bridge.mpv.play).toHaveBeenCalledWith(expect.not.objectContaining({ fit: expect.anything() }))
  unmount()
  localStorage.setItem('aniradar:imagem:v1', 'fill')
  render(<DesktopPlayer title="Ep 9" url="https://cdn.test/ep9.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Ep 9', fit: 'fill' })))
})

it('manda ao player a aparência da legenda, só quando há escolha', async () => {
  const { unmount } = render(<DesktopPlayer title="Ep 6" url="https://cdn.test/ep6.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  expect(bridge.mpv.play).toHaveBeenCalledWith(expect.not.objectContaining({ sub: expect.anything() }))
  unmount()
  localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ sub: { size: 'large' } }))
  render(<DesktopPlayer title="Ep 7" url="https://cdn.test/ep7.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Ep 7', sub: { size: 'large' } })))
})

it('desligado, o player não recebe pedido de áudio', async () => {
  render(<DesktopPlayer title="Ep 5" url="https://cdn.test/ep5.mkv" onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  expect(bridge.mpv.play).toHaveBeenCalledWith(expect.not.objectContaining({ dub: expect.anything() }))
})

describe('falha antes de o vídeo começar', () => {
  const setup = () => {
    const onStall = vi.fn()
    const onStop = vi.fn()
    render(<DesktopPlayer title="Ep 1" url="https://cdn.test/ep1.mkv" onStop={onStop} onStall={onStall} />)
    return { onStall, onStop }
  }

  it('erro do player pede outra versão, uma vez só', async () => {
    const { onStall } = setup()
    await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
    act(() => emit({ type: 'error', message: 'formato não suportado' }))
    act(() => emit({ type: 'error', message: 'de novo' }))
    expect(onStall).toHaveBeenCalledTimes(1)
    expect(onStall).toHaveBeenCalledWith('formato não suportado')
  })

  it('o player nem abriu: pede outra versão', async () => {
    vi.mocked(bridge.mpv.play).mockRejectedValue(new Error('endereço inválido'))
    const { onStall } = setup()
    await waitFor(() => expect(onStall).toHaveBeenCalledWith('endereço inválido'))
  })

  it('torrent sem vídeo: pede outra versão', async () => {
    helper.torrentInfo.mockResolvedValue(info([file(0, 'leia.txt', false)]))
    const onStall = vi.fn()
    render(<DesktopPlayer title="Ep 1" infoHash={HASH} onStop={() => {}} onStall={onStall} />)
    await waitFor(() => expect(onStall).toHaveBeenCalledWith('Este torrent não tem arquivo de vídeo.'))
  })

  it('o ajudante perdeu o torrent antes de começar: pede outra versão', async () => {
    helper.torrentInfo.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }))
    const onStall = vi.fn()
    render(<DesktopPlayer title="Ep 1" infoHash={HASH} onStop={() => {}} onStall={onStall} />)
    await waitFor(() => expect(onStall).toHaveBeenCalledTimes(1))
  })

  it('depois de começar, o erro só aparece: a versão não troca no meio', async () => {
    const { onStall } = setup()
    await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
    act(() => emit({ type: 'started' }))
    act(() => emit({ type: 'error', message: 'a conexão caiu' }))
    expect(onStall).not.toHaveBeenCalled()
    expect(screen.getByText('a conexão caiu')).toBeInTheDocument()
  })
})

it('sem a lista de arquivos ainda, pergunta de novo ao ajudante em menos de meio segundo', async () => {
  helper.torrentInfo.mockResolvedValue({ ...info([]), ready: false })
  render(<DesktopPlayer title="Ep 2" infoHash={HASH} onStop={() => {}} />)
  await waitFor(() => expect(helper.torrentInfo).toHaveBeenCalledTimes(1))
  await act(() => new Promise((r) => setTimeout(r, 450)))
  expect(helper.torrentInfo.mock.calls.length).toBeGreaterThanOrEqual(2)
})

it('com a lista pronta, volta a perguntar só de segundo em segundo', async () => {
  helper.torrentInfo.mockResolvedValue(info([file(0, 'Ep02.mkv', true)]))
  render(<DesktopPlayer title="Ep 2" infoHash={HASH} onStop={() => {}} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  const before = helper.torrentInfo.mock.calls.length
  await act(() => new Promise((r) => setTimeout(r, 450)))
  expect(helper.torrentInfo.mock.calls.length).toBe(before)
})

it('vídeo direto que não começa a tocar pede outra versão, uma vez só', async () => {
  const onStall = vi.fn()
  render(<DesktopPlayer title="Ep 3" url="https://cdn.test/ep3.mkv" onStop={() => {}} onStall={onStall} stallMs={60} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  expect(onStall).not.toHaveBeenCalled()
  await act(() => new Promise((r) => setTimeout(r, 200)))
  expect(onStall).toHaveBeenCalledTimes(1)
})

it('vídeo direto que começou não pede outra versão', async () => {
  const onStall = vi.fn()
  render(<DesktopPlayer title="Ep 3" url="https://cdn.test/ep3.mkv" onStop={() => {}} onStall={onStall} stallMs={60} />)
  await waitFor(() => expect(bridge.mpv.play).toHaveBeenCalled())
  act(() => emit({ type: 'started' }))
  await act(() => new Promise((r) => setTimeout(r, 200)))
  expect(onStall).not.toHaveBeenCalled()
})

it('vídeo direto com identificação: o player recebe como se apresentar e de que página veio', async () => {
  render(<DesktopPlayer title="Ep 3" url="https://v.test/ep3.mp4" ua="ViStream" referer="https://site.test/" onStop={() => {}} />)
  await waitFor(() =>
    expect(bridge.mpv.play).toHaveBeenCalledWith({
      url: 'https://v.test/ep3.mp4',
      subFiles: [],
      title: 'Ep 3',
      infoHash: undefined,
      resumeKey: 'Ep 3',
      ua: 'ViStream',
      referer: 'https://site.test/',
    }),
  )
})

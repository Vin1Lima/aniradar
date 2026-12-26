import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { TorrentInfo } from '../lib/helper'
import { INITIAL_STATE } from '../lib/playerState'
import type { PlayerCommand, PlayerState } from '../lib/playerState'
import PlayerView from './PlayerView'

const playing: PlayerState = {
  ...INITIAL_STATE,
  started: true,
  time: 65,
  duration: 1440,
  buffered: [{ start: 0, end: 300 }],
  tracks: [
    { id: 1, type: 'audio', lang: 'jpn', selected: true, external: false },
    { id: 2, type: 'audio', lang: 'por', title: 'Dublado', selected: false, external: false },
    { id: 1, type: 'sub', lang: 'pob', codec: 'ass', selected: true, external: false },
  ],
}

/** o mpv parou no fim do arquivo */
const finished: PlayerState = { ...playing, time: 1440, ended: true }
/** o mpv parou aos 1:05 de 24:00: o vídeo deixou de chegar */
const cutShort: PlayerState = { ...playing, paused: true, ended: true }

const torrent = (ready: boolean): TorrentInfo => ({
  infoHash: 'a'.repeat(40),
  name: 'x',
  ready,
  progress: 0.1,
  numPeers: 12,
  downloadSpeed: 3 * 1024 * 1024,
  uploadSpeed: 0,
  files: [],
})

it('rolar o menu de áudio e legendas não muda o volume', async () => {
  const { onCommand, container } = setup()
  await userEvent.click(screen.getByRole('button', { name: 'Áudio e legendas' }))
  fireEvent.wheel(screen.getByRole('dialog', { name: 'Áudio e legendas' }), { deltaY: 100 })
  expect(onCommand).not.toHaveBeenCalled()
  fireEvent.wheel(container.firstElementChild!, { deltaY: 100 })
  expect(onCommand).toHaveBeenCalledWith(expect.objectContaining({ type: 'volume' }))
})

function setup(over: Partial<Parameters<typeof PlayerView>[0]> = {}) {
  const onCommand = vi.fn<(c: PlayerCommand) => void>()
  const onWindow = vi.fn()
  const onClose = vi.fn()
  const props = {
    title: 'Frieren — Ep 2',
    state: playing,
    torrent: null,
    window: { fullscreen: false, maximized: false },
    error: null,
    onCommand,
    onWindow,
    onClose,
    ...over,
  }
  const view = render(<PlayerView {...props} />)
  return { ...props, ...view, onCommand, onWindow, onClose }
}

it('mostra título, tempo e os comandos principais', async () => {
  const { onCommand } = setup()
  expect(screen.getByRole('heading', { name: 'Frieren — Ep 2' })).toBeInTheDocument()
  expect(screen.getByText('1:05')).toBeInTheDocument()
  expect(screen.getByRole('slider', { name: 'Posição do vídeo' })).toHaveAttribute('aria-valuetext', '1:05 de 24:00')
  await userEvent.click(screen.getByRole('button', { name: 'Pausar' }))
  await userEvent.click(screen.getByRole('button', { name: 'Avançar 10 segundos' }))
  expect(onCommand).toHaveBeenNthCalledWith(1, { type: 'toggle-pause' })
  expect(onCommand).toHaveBeenNthCalledWith(2, { type: 'seek-by', by: 10 })
})

it('atalhos de teclado', () => {
  const { onCommand, onWindow, onClose } = setup()
  fireEvent.keyDown(window, { key: ' ' })
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true })
  fireEvent.keyDown(window, { key: 'ArrowUp' })
  fireEvent.keyDown(window, { key: 'm' })
  fireEvent.keyDown(window, { key: 'f' })
  fireEvent.keyDown(window, { key: 'Backspace' })
  expect(onCommand.mock.calls.map((c) => c[0])).toEqual([
    { type: 'toggle-pause' },
    { type: 'seek-by', by: -10 },
    { type: 'seek-by', by: 60 },
    { type: 'volume', value: 105 },
    { type: 'mute', value: true },
  ])
  expect(onWindow).toHaveBeenCalledWith('fullscreen')
  expect(onClose).toHaveBeenCalled()
})

it('F11 põe e tira da tela cheia pelo mesmo caminho do F', () => {
  const { onWindow } = setup()
  fireEvent.keyDown(window, { key: 'F11' })
  expect(onWindow.mock.calls).toEqual([['fullscreen']])
})

it('menu de áudio e legendas troca faixa, atraso e velocidade', async () => {
  const { onCommand } = setup()
  await userEvent.click(screen.getByRole('button', { name: 'Áudio e legendas' }))
  const menu = screen.getByRole('dialog', { name: 'Áudio e legendas' })
  expect(menu).toHaveTextContent('Português (Brasil) · ASS')
  await userEvent.click(screen.getByRole('button', { name: 'Português · Dublado' }))
  await userEvent.click(screen.getByRole('button', { name: 'Desligadas' }))
  await userEvent.click(screen.getByRole('button', { name: 'Atrasar a legenda' }))
  await userEvent.click(screen.getByRole('button', { name: '1,5×' }))
  expect(onCommand.mock.calls.map((c) => c[0])).toEqual([
    { type: 'track', kind: 'audio', id: 2 },
    { type: 'track', kind: 'sub', id: null },
    { type: 'sub-delay', value: 0.1 },
    { type: 'speed', value: 1.5 },
  ])
  // Esc fecha o menu
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('aparência da legenda: aparece com legenda ligada e avisa a escolha', async () => {
  const onSubStyle = vi.fn()
  const { rerender, ...props } = setup({ subStyle: { color: 'yellow' }, onSubStyle })
  await userEvent.click(screen.getByRole('button', { name: 'Áudio e legendas' }))
  expect(screen.getByRole('button', { name: 'Amarela' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Grande' }))
  expect(onSubStyle).toHaveBeenCalledWith({ color: 'yellow', size: 'large' })
  await userEvent.click(screen.getByRole('button', { name: 'Branca' }))
  expect(onSubStyle).toHaveBeenLastCalledWith({})
  const off = { ...playing, tracks: playing.tracks.map((t) => (t.type === 'sub' ? { ...t, selected: false } : t)) }
  rerender(<PlayerView {...props} state={off} />)
  expect(screen.queryByRole('button', { name: 'Grande' })).toBeNull()
})

it('enquanto carrega mostra peers e velocidade do torrent', () => {
  const { rerender, ...p } = setup({ state: INITIAL_STATE, torrent: torrent(false) })
  expect(screen.getByRole('status')).toHaveTextContent('Procurando peers…')
  rerender(<PlayerView {...p} state={{ ...playing, buffering: true, bufferPercent: 42 }} torrent={torrent(true)} />)
  expect(screen.getByRole('status')).toHaveTextContent('Carregando… 42%')
  expect(document.querySelector('.vp-center-detail')).toHaveTextContent('12 peers · 3 MB/s')
})

it('continuar de onde parou dá para desfazer', async () => {
  const { onCommand } = setup({ resumedFrom: 754 })
  expect(screen.getByText(/Continuando de 12:34/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Começar do início' }))
  expect(onCommand).toHaveBeenCalledWith({ type: 'seek', to: 0 })
  expect(screen.queryByText(/Continuando de/)).toBeNull()
})

it('"Continuando de": os 9 segundos contam de quando o vídeo aparece, não de quando foi pedido', () => {
  vi.useFakeTimers()
  try {
    // torrent: o vídeo leva mais que os 9 s do aviso para começar
    const { rerender, ...p } = setup({ resumedFrom: 754, state: INITIAL_STATE })
    expect(screen.queryByText(/Continuando de/)).toBeNull()
    act(() => vi.advanceTimersByTime(20_000))
    rerender(<PlayerView {...p} state={playing} />)
    expect(screen.getByText(/Continuando de 12:34/)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(8900))
    expect(screen.getByRole('button', { name: 'Começar do início' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(200))
    expect(screen.queryByText(/Continuando de/)).toBeNull()

    // outra versão (troca automática) que continua do mesmo ponto: avisa de novo quando ela aparece
    rerender(<PlayerView {...p} state={INITIAL_STATE} />)
    act(() => vi.advanceTimersByTime(15_000))
    expect(screen.queryByText(/Continuando de/)).toBeNull()
    rerender(<PlayerView {...p} state={playing} />)
    expect(screen.getByText(/Continuando de 12:34/)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(9100))
    expect(screen.queryByText(/Continuando de/)).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('no fim oferece ver de novo ou voltar', async () => {
  const { onCommand, onClose } = setup({ state: finished })
  await userEvent.click(screen.getByRole('button', { name: 'Ver de novo' }))
  expect(onCommand).toHaveBeenCalledWith({ type: 'seek', to: 0 })
  expect(onCommand).toHaveBeenCalledWith({ type: 'pause', value: false })
  await userEvent.click(screen.getByRole('button', { name: 'Voltar ao ViStream' }))
  expect(onClose).toHaveBeenCalled()
})

describe('o vídeo parou de chegar antes do fim', () => {
  it('avisa, em vez de dizer que o episódio acabou, e não passa para o próximo', () => {
    vi.useFakeTimers()
    try {
      const onNext = vi.fn()
      setup({ next: 'Frieren — Ep 3', onNext, state: cutShort })
      expect(screen.getByRole('alert')).toHaveTextContent('O vídeo parou de chegar')
      expect(screen.getByRole('alert')).toHaveTextContent('1:05')
      expect(screen.queryByText('Fim do episódio')).toBeNull()
      expect(screen.queryByText(/começa em/)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Assistir o próximo' })).toBeNull()
      act(() => vi.advanceTimersByTime(30_000))
      expect(onNext).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('"Tentar de novo" pede o mesmo vídeo de novo; também dá para sair', async () => {
    const { onCommand, onClose } = setup({ state: cutShort })
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onCommand.mock.calls).toEqual([[{ type: 'retry' }]])
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao ViStream' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('sem saber a duração, o fim é o que o mpv diz', () => {
    setup({ state: { ...cutShort, duration: null } })
    expect(screen.getByText('Fim')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

it('erro aparece no meio, com botão para voltar', () => {
  setup({ error: 'O mpv não conseguiu abrir este vídeo.' })
  expect(screen.getByRole('alert')).toHaveTextContent('O mpv não conseguiu abrir este vídeo.')
})

it('erro com o vídeo já começado (o mpv fechou): o fundo volta a ficar escuro, sem mostrar a área de trabalho', () => {
  const { container, rerender, ...p } = setup()
  expect(container.querySelector('.vplayer')).toHaveClass('vp-started')
  rerender(<PlayerView {...p} error="O player fechou sozinho duas vezes seguidas. Feche e tente outra versão." />)
  expect(container.querySelector('.vplayer')).not.toHaveClass('vp-started')
  expect(screen.getByRole('alert')).toHaveTextContent('fechou sozinho')
})

it('controles somem com o vídeo tocando e o mouse parado', () => {
  vi.useFakeTimers()
  try {
    const { container } = setup()
    expect(container.querySelector('.vplayer')).not.toHaveClass('vp-idle')
    act(() => vi.advanceTimersByTime(3000))
    expect(container.querySelector('.vplayer')).toHaveClass('vp-idle')
    fireEvent.pointerMove(container.querySelector('.vplayer')!)
    expect(container.querySelector('.vplayer')).not.toHaveClass('vp-idle')
  } finally {
    vi.useRealTimers()
  }
})

it('com faixas na tela, o botão e a tecla Z trocam a imagem e dizem qual ficou', async () => {
  const onFit = vi.fn()
  const { rerender, ...props } = setup({ state: { ...playing, bars: true }, fit: 'whole', onFit })
  await userEvent.click(screen.getByRole('button', { name: 'Imagem inteira. Trocar' }))
  expect(onFit).toHaveBeenLastCalledWith('wide')
  rerender(<PlayerView {...props} fit="wide" />)
  expect(screen.getByRole('status')).toHaveTextContent('Imagem ampliada')
  fireEvent.keyDown(window, { key: 'z' })
  expect(onFit).toHaveBeenLastCalledWith('fill')
})

it('sem faixas não há o que ampliar: sem botão, e a tecla não faz nada', () => {
  const onFit = vi.fn()
  setup({ fit: 'fill', onFit })
  expect(screen.queryByRole('button', { name: /Imagem/ })).toBeNull()
  fireEvent.keyDown(window, { key: 'z' })
  expect(onFit).not.toHaveBeenCalled()
})

it('mostra a versão escolhida e o aviso de troca de versão', () => {
  setup({ detail: 'Torrentio · Duna 2021 1080p', notice: '“A” não começou a tocar. Tentando a próxima: “B”.' })
  expect(screen.getByText('Torrentio · Duna 2021 1080p')).toBeInTheDocument()
  expect(screen.getByText(/Tentando a próxima/)).toBeInTheDocument()
})

it('próximo episódio: botão, aviso nos últimos segundos e atalho', async () => {
  const onNext = vi.fn()
  const { rerender, ...p } = setup({ next: 'Frieren — Ep 3', onNext })
  expect(screen.queryByText('Assistir agora')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Próximo episódio' }))
  expect(onNext).toHaveBeenCalledTimes(1)

  rerender(<PlayerView {...p} next="Frieren — Ep 3" onNext={onNext} state={{ ...playing, time: 1410 }} />)
  await userEvent.click(screen.getByRole('button', { name: 'Assistir agora' }))
  expect(onNext).toHaveBeenCalledTimes(2)
  await userEvent.click(screen.getByRole('button', { name: 'Dispensar o próximo episódio' }))
  expect(screen.queryByText('Assistir agora')).toBeNull()

  fireEvent.keyDown(window, { key: 'N', shiftKey: true })
  expect(onNext).toHaveBeenCalledTimes(3)
})

describe('pular trechos', () => {
  const intro = { kind: 'intro' as const, start: 60, end: 150, exact: true }
  const credits = { kind: 'credits' as const, start: 1300, end: 1430, exact: true }
  const at = (time: number): PlayerState => ({ ...playing, time })

  it('na abertura mostra o botão e pula para o fim dela; S faz o mesmo', async () => {
    const { onCommand } = setup({ parts: [intro] })
    await userEvent.click(screen.getByRole('button', { name: 'Pular abertura' }))
    fireEvent.keyDown(window, { key: 's' })
    expect(onCommand.mock.calls).toEqual([[{ type: 'seek', to: 150 }], [{ type: 'seek', to: 150 }]])
  })

  it('fora do trecho não há botão, e S não faz nada', () => {
    const { onCommand } = setup({ parts: [intro], state: at(200) })
    expect(screen.queryByRole('button', { name: /^Pular/ })).toBeNull()
    fireEvent.keyDown(window, { key: 's' })
    expect(onCommand).not.toHaveBeenCalled()
  })

  it('créditos até o fim com próximo: mostra o cartão Próximo mais cedo', () => {
    const onNext = vi.fn()
    setup({ parts: [credits], state: at(1310), next: 'Frieren — Ep 3', onNext })
    expect(screen.getByRole('button', { name: 'Assistir agora' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pular/ })).toBeNull()
    fireEvent.keyDown(window, { key: 's' })
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('créditos com cena depois: mostra Pular créditos, e nunca junto com o cartão', () => {
    const scene = { ...credits, end: 1410 }
    const { rerender, ...props } = setup({ parts: [scene], state: at(1310), next: 'Ep 3', onNext: vi.fn() })
    expect(screen.getByRole('button', { name: 'Pular créditos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Assistir agora' })).toBeNull()
    rerender(<PlayerView {...props} state={at(1405)} />)
    expect(screen.queryByRole('button', { name: 'Pular créditos' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Assistir agora' })).toBeInTheDocument()
  })

  it('pular sozinho: uma vez só, com Voltar', async () => {
    const { rerender, ...props } = setup({ parts: [intro], autoSkip: true })
    expect(props.onCommand.mock.calls).toEqual([[{ type: 'seek', to: 150 }]])
    rerender(<PlayerView {...props} state={at(150)} />)
    expect(screen.getByText('Abertura pulada')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver a abertura' }))
    expect(props.onCommand).toHaveBeenLastCalledWith({ type: 'seek', to: 60 })
    rerender(<PlayerView {...props} state={at(61)} />)
    expect(props.onCommand).toHaveBeenCalledTimes(2)
    // no episódio seguinte pula de novo
    rerender(<PlayerView {...props} title="Frieren — Ep 3" state={at(62)} />)
    expect(props.onCommand).toHaveBeenCalledTimes(3)
  })

  it('tempo que não é deste arquivo não pula sozinho, mas mostra o botão; créditos também não', () => {
    const { onCommand, rerender, ...props } = setup({ parts: [{ ...intro, exact: false }], autoSkip: true })
    expect(screen.getByRole('button', { name: 'Pular abertura' })).toBeInTheDocument()
    rerender(<PlayerView {...props} onCommand={onCommand} parts={[{ ...credits, end: 1400 }]} state={at(1310)} />)
    expect(onCommand).not.toHaveBeenCalled()
  })
})

it('no fim conta e passa sozinho para o próximo; dá para cancelar', () => {
  vi.useFakeTimers()
  try {
    const onNext = vi.fn()
    const { rerender, ...p } = setup({ next: 'Frieren — Ep 3', onNext, state: finished })
    expect(screen.getByText(/começa em 10 s/)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(10_000))
    expect(onNext).toHaveBeenCalledTimes(1)

    // outro episódio que acabou: cancelar para a contagem
    rerender(<PlayerView {...p} title="Frieren — Ep 3" next="Frieren — Ep 4" onNext={onNext} state={finished} />)
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    act(() => vi.advanceTimersByTime(20_000))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Assistir o próximo' })).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

it('procurando a versão do próximo', () => {
  setup({ state: INITIAL_STATE, searching: true })
  expect(screen.getByRole('status')).toHaveTextContent('Procurando a melhor versão…')
})

it('o leitor de tela ouve o que mudou, não a porcentagem e a velocidade a cada segundo', () => {
  const { rerender, ...p } = setup({ state: { ...playing, buffering: true, bufferPercent: 42 }, torrent: torrent(true) })
  const spoken = () => {
    const el = screen.getByRole('status').cloneNode(true) as HTMLElement
    el.querySelectorAll('[aria-hidden]').forEach((x) => x.remove())
    return el.textContent
  }
  expect(spoken()).toBe('Carregando…')
  rerender(<PlayerView {...p} next="Ep 3" onNext={() => {}} state={finished} />)
  expect(spoken()).toBe('Próximo: Ep 3. Começa em 10 segundos.')
})

it('atalhos continuam valendo depois de mexer no volume', () => {
  const { onCommand } = setup()
  const slider = screen.getByLabelText('Volume')
  slider.focus()
  fireEvent.keyDown(slider, { key: ' ' })
  expect(onCommand).toHaveBeenCalledWith({ type: 'toggle-pause' })
})

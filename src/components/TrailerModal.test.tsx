import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { VideoSource } from '../lib/video'
import TrailerModal from './TrailerModal'

const source: VideoSource = {
  key: 'trailer', label: 'Trailer', kind: 'trailer',
  embedUrl: 'https://www.youtube-nocookie.com/embed/abc',
  watchUrl: 'https://www.youtube.com/watch?v=abc',
}

it('Esc fecha', () => {
  const onClose = vi.fn()
  render(<TrailerModal source={source} onClose={onClose} />)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})

it('clicar no fundo fecha, clicar no conteúdo não', async () => {
  const onClose = vi.fn()
  render(<TrailerModal source={source} onClose={onClose} />)
  await userEvent.click(screen.getByText(/bloqueados no Brasil/))
  expect(onClose).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('dialog'))
  expect(onClose).toHaveBeenCalledOnce()
})

it('botão Fechar e trailer tocando ao abrir', async () => {
  const onClose = vi.fn()
  render(<TrailerModal source={source} onClose={onClose} />)
  expect(screen.getByTitle('Trailer').getAttribute('src')).toContain('autoplay=1')
  await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
  expect(onClose).toHaveBeenCalledOnce()
})

it('trava a rolagem enquanto aberta e devolve ao fechar', () => {
  document.body.style.overflow = 'auto'
  const { unmount } = render(<TrailerModal source={source} onClose={() => {}} />)
  expect(document.body.style.overflow).toBe('hidden')
  unmount()
  expect(document.body.style.overflow).toBe('auto')
})

it('devolve o foco ao Fechar depois que o vídeo carrega, para o Esc continuar funcionando', () => {
  render(<TrailerModal source={source} onClose={() => {}} />)
  const frame = screen.getByTitle('Trailer')
  frame.setAttribute('tabindex', '0')
  frame.focus()
  fireEvent.load(frame)
  expect(screen.getByRole('button', { name: 'Fechar' })).toHaveFocus()
})

it('ao fechar, devolve o foco ao botão que abriu', () => {
  const opener = document.createElement('button')
  document.body.appendChild(opener)
  opener.focus()
  const { unmount } = render(<TrailerModal source={source} onClose={() => {}} />)
  expect(opener).not.toHaveFocus()
  unmount()
  expect(opener).toHaveFocus()
  opener.remove()
})

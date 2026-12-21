import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import type { VideoSource } from '../lib/video'
import VideoPlayer from './VideoPlayer'

const trailer: VideoSource = {
  key: 'trailer', label: 'Trailer', kind: 'trailer',
  embedUrl: 'https://www.youtube-nocookie.com/embed/abc',
  watchUrl: 'https://www.youtube.com/watch?v=abc',
}
const eps: VideoSource = {
  key: 'pl', label: 'Episódios (YouTube)', kind: 'episodes',
  embedUrl: 'https://www.youtube-nocookie.com/embed/videoseries?list=PL1',
  watchUrl: 'https://www.youtube.com/playlist?list=PL1',
}

it('começa na primeira fonte e troca ao clicar na aba', async () => {
  render(<VideoPlayer sources={[trailer, eps]} />)
  expect(screen.getByTitle('Trailer')).toHaveAttribute('src', trailer.embedUrl)
  expect(screen.getByRole('link', { name: /Abrir no YouTube/ })).toHaveAttribute('href', trailer.watchUrl)
  await userEvent.click(screen.getByRole('tab', { name: 'Episódios (YouTube)' }))
  expect(screen.getByTitle('Episódios (YouTube)')).toHaveAttribute('src', eps.embedUrl)
  expect(screen.getByRole('link', { name: /Abrir no YouTube/ })).toHaveAttribute('href', eps.watchUrl)
})

it('uma fonte só não mostra abas', () => {
  render(<VideoPlayer sources={[trailer]} />)
  expect(screen.queryByRole('tab')).toBeNull()
})

it('autoPlay acrescenta autoplay=1 com o separador certo', () => {
  const { unmount } = render(<VideoPlayer sources={[trailer]} autoPlay />)
  expect(screen.getByTitle('Trailer')).toHaveAttribute('src', `${trailer.embedUrl}?autoplay=1`)
  unmount()
  render(<VideoPlayer sources={[eps]} autoPlay />)
  expect(screen.getByTitle('Episódios (YouTube)')).toHaveAttribute('src', `${eps.embedUrl}&autoplay=1`)
})

it('iframe envia referrer, exigido pelo YouTube', () => {
  render(<VideoPlayer sources={[trailer]} />)
  expect(screen.getByTitle('Trailer')).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
})

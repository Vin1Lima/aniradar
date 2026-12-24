import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import LazyImg from './LazyImg'

beforeEach(() => {
  // o vigia é um só para o app; cada teste usa o dele
  vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof show) { show = cb } observe() {} unobserve() {} })
})
afterEach(() => {
  vi.unstubAllGlobals()
  delete (HTMLImageElement.prototype as { loading?: unknown }).loading
})

it('navegador que já sabe esperar: deixa com ele', () => {
  Object.defineProperty(HTMLImageElement.prototype, 'loading', { configurable: true, value: 'eager', writable: true })
  const { container } = render(<LazyImg src="https://x/a.jpg" />)
  expect(container.querySelector('img')!.getAttribute('src')).toBe('https://x/a.jpg')
})

let show: (e: { isIntersecting: boolean; target: Element }[]) => void = () => {}

it('navegador antigo (TVs até 2020): a imagem só é pedida perto de aparecer', () => {
  const unobserve = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: typeof show) {
        show = cb
      }
      observe() {}
      unobserve = unobserve
    },
  )
  const { container } = render(<LazyImg src="https://x/a.jpg" className="c" />)
  const img = container.querySelector('img')!
  expect(img.className).toBe('c')
  expect(img.hasAttribute('src')).toBe(false)
  act(() => show([{ isIntersecting: false, target: img }]))
  expect(img.hasAttribute('src')).toBe(false)
  act(() => show([{ isIntersecting: true, target: img }]))
  expect(img.getAttribute('src')).toBe('https://x/a.jpg')
  expect(unobserve).toHaveBeenCalledWith(img)
})

it('numa linha que rola para o lado, pede também as próximas capas', () => {
  const { container } = render(
    <div className="row-scroll">
      {['a', 'b', 'c', 'd', 'e'].map((n) => <LazyImg key={n} src={`https://x/${n}.jpg`} />)}
    </div>,
  )
  const imgs = Array.from(container.querySelectorAll('img'))
  act(() => show([{ isIntersecting: true, target: imgs[0] }]))
  expect(imgs.map((i) => i.hasAttribute('src'))).toEqual([true, true, true, true, false])
})

it('sem nenhum dos dois, mostra a imagem direto', () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const { container } = render(<LazyImg src="https://x/a.jpg" />)
  expect(container.querySelector('img')!.getAttribute('src')).toBe('https://x/a.jpg')
})

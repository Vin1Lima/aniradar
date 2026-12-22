import { expect, it } from 'vitest'
import { CSP } from './csp.ts'

const rule = (name: string) => CSP.split('; ').find((d) => d.startsWith(`${name} `))

it('só roda código que veio com o app', () => {
  expect(rule('script-src')).toBe("script-src 'self'")
  expect(rule('object-src')).toBe("object-src 'none'")
  expect(rule('base-uri')).toBe("base-uri 'none'")
})

it('deixa passar o que o app usa: add-ons, ajudante, capas e trailers', () => {
  expect(rule('connect-src')).toContain('http:')
  expect(rule('media-src')).toContain('http:')
  expect(rule('img-src')).toContain('https:')
  expect(rule('frame-src')).toBe('frame-src https://www.youtube-nocookie.com https://www.dailymotion.com https://geo.dailymotion.com')
})

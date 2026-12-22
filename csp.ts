// Política de segurança de conteúdo (CSP) das telas: só roda código que veio com o app. Se um add-on
// ou site conseguir pôr um script na página, o navegador não o executa.
import type { Plugin } from 'vite'

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  // capas, vídeos e add-ons vêm de endereços que a pessoa escolhe (e do ajudante, em http://127.0.0.1)
  "img-src 'self' https: http: data: blob:",
  "media-src 'self' https: http: blob:",
  "connect-src 'self' https: http:",
  // o www.dailymotion.com manda para o geo.dailymotion.com
  'frame-src https://www.youtube-nocookie.com https://www.dailymotion.com https://geo.dailymotion.com',
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

/** Põe a política no index.html do build. No "npm run dev" não: o Vite usa scripts na própria página. */
export function cspPlugin(): Plugin {
  return {
    name: 'vistream-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    ],
  }
}

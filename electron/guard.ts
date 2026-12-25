// O que o processo principal aceita da página, dos add-ons e dos sites embutidos.

import type { SkipPart } from '../src/lib/skip.ts'

const APP_ORIGIN = 'app://aniradar'

/**
 * Endereço que o mpv pode abrir: só http e https. Os add-ons são de terceiros, e o mpv também abre
 * arquivos do computador, pastas de rede (que mandam a senha do Windows) e protocolos próprios.
 */
export function playableUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

/** Texto que vai num cabeçalho do pedido do vídeo (a identificação do player): só letras comuns, sem quebra de linha. */
export function headerText(value: unknown): string | undefined {
  return typeof value === 'string' && /^[\x20-\x7e]{1,200}$/.test(value) ? value : undefined
}

const MAX_PARTS = 20
const DAY_SECS = 86_400
const secs = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= DAY_SECS

/** Trechos de pular: os tempos vêm de bases de fora do app. */
export function cleanParts(v: unknown): SkipPart[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, MAX_PARTS).flatMap((p): SkipPart[] => {
    const { kind, start, end, length, scene } = (p ?? {}) as Record<string, unknown>
    if ((kind !== 'intro' && kind !== 'recap' && kind !== 'credits') || !secs(start) || (end !== null && !secs(end))) return []
    return [{ kind, start, end, ...(secs(length) ? { length } : {}), ...(scene === true ? { scene } : {}) }]
  })
}

/** A página é do próprio app (ou do "npm run dev", quando ele roda do código)? */
export function isAppUrl(url: string | undefined, devUrl?: string): boolean {
  if (!url) return false
  if (url.startsWith(`${APP_ORIGIN}/`)) return true
  if (!devUrl) return false
  try {
    return new URL(url).origin === new URL(devUrl).origin
  } catch {
    return false
  }
}

/** Permissões do navegador: tela cheia (trailers) e copiar texto. Câmera, microfone, local e o resto, não. */
export function allowPermission(permission: string): boolean {
  return permission === 'fullscreen' || permission === 'clipboard-sanitized-write'
}

/**
 * Tira o menu padrão do Electron ("File Edit View…", em inglês, que o Alt mostrava). Com ele vinham atalhos
 * que atrapalham: F11 punha a janela em tela cheia por fora do controle do player, Ctrl+R recarregava a tela,
 * Ctrl+Shift+I abria as ferramentas, Ctrl + e Ctrl - davam zoom, Ctrl+W fechava a janela. Copiar, recortar e
 * colar não dependem dele: no Windows quem trata é o Chromium, na própria página.
 * Chamado antes de o app ficar pronto, o Electron nem chega a montar o menu.
 * Rodando do código com o "npm run dev" [devUrl] o menu fica: recarregar e as ferramentas ajudam.
 */
export function dropDefaultMenu(menu: { setApplicationMenu(menu: null): void }, devUrl?: string): void {
  if (!devUrl) menu.setApplicationMenu(null)
}

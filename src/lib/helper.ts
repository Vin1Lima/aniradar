import type { TorrentFile, TorrentInfo } from '../../helper/types.ts'

export type { TorrentFile, TorrentInfo }

import { desktop, isTv } from './desktop'

/** No app de desktop o ajudante roda por dentro, numa porta escolhida na hora. */
export const HELPER_URL = desktop()?.helperUrl || 'http://127.0.0.1:8787'

export class HelperError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function fail(res: Response): Promise<never> {
  let message = `O ajudante respondeu com erro ${res.status}.`
  try {
    const data: unknown = await res.json()
    if (data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string') {
      message = (data as { error: string }).error
    }
  } catch {
    // resposta sem JSON: fica a mensagem genérica
  }
  throw new HelperError(res.status, message)
}

/** true quando o ajudante local está respondendo. Nunca rejeita. */
export async function helperOnline(): Promise<boolean> {
  const wake = desktop()?.wake
  if (wake) return wake()
  try {
    const res = await fetch(`${HELPER_URL}/status`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

/** [ua]: como o ajudante se apresenta ao site; [referer]: de que página diz que veio. Sem isso, do jeito dele. */
export async function fetchFeedText(url: string, opts: { ua?: string; referer?: string } = {}): Promise<string> {
  const who = (opts.ua ? `&ua=${encodeURIComponent(opts.ua)}` : '') + (opts.referer ? `&ref=${encodeURIComponent(opts.referer)}` : '')
  const res = await fetch(`${HELPER_URL}/feed?url=${encodeURIComponent(url)}${who}`)
  if (!res.ok) return fail(res)
  return res.text()
}

/** O XML de um feed: pelo ajudante quando ligado (sem bloqueio de CORS), senão direto. */
export async function loadFeedXml(url: string): Promise<string> {
  if (isTv()) {
    const direct = await download(url)
    if (direct) return direct.text()
  }
  if (await helperOnline()) return fetchFeedText(url)
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error()
    return await res.text()
  } catch {
    throw new Error('Este site não deixa o app ler o feed. Ligue o ajudante com "npm run torrent".')
  }
}

/** O serviço da TV roda num Node antigo, que não reconhece os certificados novos; a página da TV reconhece. */
async function download(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    return res.ok ? res : null
  } catch {
    return null
  }
}

/**
 * `wanted`: ainda se quer este torrent? Na TV o .torrent é baixado antes, e nesse meio-tempo a pessoa pode ter
 * aberto outro vídeo; entregar o antigo derrubaria o novo. Nesse caso devolve null.
 */
export function addTorrent(input: { magnet: string } | { url: string } | Blob): Promise<string>
export function addTorrent(input: { magnet: string } | { url: string } | Blob, wanted: () => boolean): Promise<string | null>
export async function addTorrent(input: { magnet: string } | { url: string } | Blob, wanted?: () => boolean): Promise<string | null> {
  if (isTv() && 'url' in input) {
    const file = await download(input.url)
    const body = file && (await file.blob())
    if (wanted && !wanted()) return null
    if (body) return addTorrent(body)
  }
  const isFile = typeof Blob !== 'undefined' && input instanceof Blob
  const res = await fetch(`${HELPER_URL}/torrents`, {
    method: 'POST',
    headers: { 'Content-Type': isFile ? 'application/x-bittorrent' : 'application/json' },
    body: isFile ? input : JSON.stringify(input),
  })
  if (!res.ok) return fail(res)
  const data = (await res.json()) as { infoHash: string }
  return data.infoHash
}

export async function torrentInfo(infoHash: string): Promise<TorrentInfo> {
  const res = await fetch(`${HELPER_URL}/torrents/${infoHash}`, { signal: AbortSignal.timeout(4000) })
  if (!res.ok) return fail(res)
  return (await res.json()) as TorrentInfo
}

/** Para e apaga o torrent. Nunca rejeita: é usado ao sair da página. */
export async function removeTorrent(infoHash: string): Promise<void> {
  try {
    await fetch(`${HELPER_URL}/torrents/${infoHash}`, { method: 'DELETE', keepalive: true })
  } catch {
    // ajudante desligado: ele mesmo já apagou ou vai apagar ao religar
  }
}

export function streamUrl(infoHash: string, index: number): string {
  return `${HELPER_URL}/stream/${infoHash}/${index}`
}

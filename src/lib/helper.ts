import type { TorrentFile, TorrentInfo } from '../../helper/types.ts'

export type { TorrentFile, TorrentInfo }

import { desktop } from './desktop'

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
  try {
    const res = await fetch(`${HELPER_URL}/status`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

export async function fetchFeedText(url: string): Promise<string> {
  const res = await fetch(`${HELPER_URL}/feed?url=${encodeURIComponent(url)}`)
  if (!res.ok) return fail(res)
  return res.text()
}

/** O XML de um feed: pelo ajudante quando ligado (sem bloqueio de CORS), senão direto. */
export async function loadFeedXml(url: string): Promise<string> {
  if (await helperOnline()) return fetchFeedText(url)
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error()
    return await res.text()
  } catch {
    throw new Error('Este site não deixa o app ler o feed. Ligue o ajudante com "npm run torrent".')
  }
}

export async function addTorrent(input: { magnet: string } | { url: string } | File): Promise<string> {
  const isFile = typeof File !== 'undefined' && input instanceof File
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

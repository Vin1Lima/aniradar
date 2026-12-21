// Ajustes para o vídeo começar rápido: mais trackers para achar peers, mais conexões e os
// pedaços que o player lê primeiro (início e fim do arquivo) pedidos antes de todo o resto.

/**
 * Trackers públicos somados aos do magnet. Os do add-on vêm primeiro; estes ajudam quando
 * o magnet traz poucos ou nenhum (o DHT sozinho demora para achar peers).
 */
export const EXTRA_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://explodie.org:6969/announce',
  'udp://tracker.theoks.net:6969/announce',
  'udp://tracker.dler.org:6969/announce',
  'udp://tracker-udp.gbitt.info:80/announce',
  'udp://tracker.tiny-vps.com:6969/announce',
  'http://nyaa.tracker.wf:7777/announce',
  'udp://tracker.moeking.me:6969/announce',
]

/** Conexões por torrent (o padrão do webtorrent é 55). */
export const MAX_CONNS = 120

/** Quanto do começo e do fim do vídeo é pedido com urgência. */
export const HEAD_BYTES = 8 * 1024 * 1024
export const TAIL_BYTES = 8 * 1024 * 1024

export interface PieceRange {
  start: number
  end: number
}

/**
 * Pedaços do começo e do fim de um arquivo dentro do torrent. O player lê o começo para
 * abrir o vídeo e, em MKV e MP4, pula para o fim para ler o índice (sem ele não dá para
 * avançar e, em alguns MP4, nem começar).
 */
export function edgePieces(offset: number, length: number, pieceLength: number): PieceRange[] {
  if (length <= 0 || pieceLength <= 0) return []
  const first = Math.floor(offset / pieceLength)
  const last = Math.floor((offset + length - 1) / pieceLength)
  const headEnd = Math.min(last, Math.floor((offset + Math.min(length, HEAD_BYTES) - 1) / pieceLength))
  const tailStart = Math.max(first, Math.floor((offset + Math.max(0, length - TAIL_BYTES)) / pieceLength))
  if (tailStart <= headEnd + 1) return [{ start: first, end: last }]
  return [
    { start: first, end: headEnd },
    { start: tailStart, end: last },
  ]
}

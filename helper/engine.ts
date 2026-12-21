import { mkdir, rm } from 'node:fs/promises'
import WebTorrent from 'webtorrent'
import type { WebTorrentTorrent } from 'webtorrent'
import { isVideoFile } from './http.ts'
import { EXTRA_TRACKERS, MAX_CONNS, edgePieces } from './speed.ts'
import type { Engine, TorrentInfo } from './types.ts'

/** Motor real: baixa com o webtorrent, um torrent por vez, na pasta indicada. */
export function createWebTorrentEngine(dir: string): Engine {
  const client = new WebTorrent({ maxConns: MAX_CONNS })
  let current: WebTorrentTorrent | null = null

  // erros de rede do cliente não devem derrubar o ajudante
  client.on('error', (err: Error) => console.error('[torrent]', err.message))

  // add e remove nunca rodam ao mesmo tempo: senão a limpeza da pasta de um torrent que está
  // saindo apagaria os arquivos do que acabou de entrar
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task)
    queue = run.catch(() => {})
    return run
  }

  const find = (infoHash: string) =>
    current && !current.destroyed && current.infoHash === infoHash ? current : null

  async function drop(torrent: WebTorrentTorrent) {
    if (current === torrent) current = null
    if (torrent.destroyed) return
    // o callback só chega quando o destroy (e a remoção dos arquivos) terminou de verdade
    await new Promise<void>((resolve) => {
      const done = (err?: Error | null) => {
        if (err) console.error('[torrent] falha ao remover:', err.message)
        resolve()
      }
      client.remove(torrent, { destroyStore: true }, done).catch(done)
    })
    // o webtorrent apaga os arquivos mas deixa as pastas vazias para trás
    try {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
      await mkdir(dir, { recursive: true })
    } catch (err) {
      console.error('[torrent] falha ao limpar a pasta:', (err as Error).message)
    }
  }

  return {
    add: (input) =>
      serial(async () => {
        if (current) await drop(current)
        return new Promise<string>((resolve, reject) => {
        let torrent: WebTorrentTorrent
        try {
          torrent = client.add(input, { path: dir, destroyStoreOnDestroy: true, announce: EXTRA_TRACKERS })
        } catch (err) {
          reject(err)
          return
        }
        current = torrent
        torrent.on('error', (err: Error) => {
          console.error('[torrent]', err.message)
          if (current === torrent) current = null
          reject(err)
        })
        // sem isso o webtorrent baixaria todos os arquivos; só baixamos o que for tocado
        torrent.once('ready', () => {
          try {
            torrent.deselect(0, torrent.pieces.length - 1)
            for (const file of torrent.files) file.deselect()
          } catch {
            // versões que não têm seleção por faixa: segue com a seleção por arquivo
          }
        })
        // removido antes de ter info hash: não deixa o pedido pendurado
        torrent.once('close', () => reject(new Error('o torrent foi removido')))
        if (torrent.infoHash) resolve(torrent.infoHash)
        else torrent.once('infoHash', () => resolve(torrent.infoHash))
        })
      }),

    info(infoHash): TorrentInfo | null {
      const t = find(infoHash)
      if (!t) return null
      return {
        infoHash: t.infoHash,
        name: t.name || '',
        ready: t.ready,
        progress: t.ready ? t.progress : 0,
        numPeers: t.numPeers,
        downloadSpeed: t.downloadSpeed,
        uploadSpeed: t.uploadSpeed,
        files: t.ready
          ? t.files.map((f, index) => ({
              index,
              name: f.path.replace(/\\/g, '/'),
              length: f.length,
              progress: f.progress,
              isVideo: isVideoFile(f.name),
            }))
          : [],
      }
    },

    open(infoHash, index) {
      const t = find(infoHash)
      const file = t?.ready ? t.files[index] : undefined
      if (!t || !file) return null
      // abrir um vídeo desmarca os outros vídeos; legendas e afins abrem sem parar o vídeo em curso
      const opensVideo = isVideoFile(file.name)
      t.files.forEach((f, i) => {
        if (i === index) f.select()
        else if (opensVideo && isVideoFile(f.name)) f.deselect()
      })
      // o player lê o começo e logo pula para o índice no fim: os dois vêm antes do resto
      if (opensVideo) {
        try {
          for (const r of edgePieces(file.offset, file.length, t.pieceLength)) {
            t.select(r.start, r.end, 1)
            t.critical(r.start, r.end)
          }
        } catch (err) {
          console.error('[torrent] não priorizou o começo e o fim:', (err as Error).message)
        }
      }
      return {
        name: file.name,
        length: file.length,
        createStream: (range) => file.createReadStream(range),
      }
    },

    remove: (infoHash) =>
      serial(async () => {
        const t = find(infoHash)
        if (t) await drop(t)
      }),

    destroy() {
      current = null
      return new Promise<void>((resolve) => client.destroy(() => resolve()))
    },
  }
}

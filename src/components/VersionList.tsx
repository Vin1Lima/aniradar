import { useEffect, useState } from 'react'
import { canTorrent, isTv } from '../lib/desktop'
import { usePrefs } from '../lib/prefs'
import { analyze, rankVersions } from '../lib/rank'
import type { Ranked } from '../lib/rank'
import type { Gathered } from '../lib/sources'
import type { Version } from '../lib/versions'

interface Props {
  /** nome acessível da lista ("Versões do episódio 2") */
  label: string
  /** muda quando é outro item: a lista busca de novo */
  loadKey: string
  gather: () => Promise<Gathered>
  /** nomes dos add-ons, para o "Procurando em…" */
  sources: string[]
  /** false no site com o ajudante desligado: só dá para abrir no cliente de torrent */
  canPlay: boolean
  /** no app de desktop o mpv toca qualquer formato e vídeos diretos */
  desktop: boolean
  busy: boolean
  /** a versão que está tocando agora */
  currentKey?: string
  onWatch: (v: Version) => void
}

/** filmes populares chegam a centenas de versões: mostra as melhores e o resto a pedido */
const SHOWN = 40

/** Todas as versões de um vídeo, da melhor nota para a pior, para trocar a que o app escolheu. */
export default function VersionList({ label, loadKey, gather, sources, canPlay, desktop, busy, currentKey, onWatch }: Props) {
  const [result, setResult] = useState<Gathered | null>(null)
  const [all, setAll] = useState(false)
  const [prefs] = usePrefs()

  useEffect(() => {
    let alive = true
    setResult(null)
    setAll(false)
    void gather()
      .catch((): Gathered => ({ versions: [], failed: sources, noKitsu: false }))
      .then((r) => alive && setResult(r))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey])

  const ranked: Ranked[] = result
    ? rankVersions(
        result.versions.filter((v) => (v.url ? desktop : canTorrent())),
        { desktop, tv: isTv(), preferDub: prefs.ptDub },
      )
    : []
  const noDub = !!prefs.ptDub && ranked.length > 0 && !ranked.some(({ version }) => analyze(version).ptDub || analyze(version).maybePtDub)

  return (
    <div className="versions" aria-label={label}>
      {!result && sources.length > 0 && <p className="hint">Procurando em {sources.join(', ')}…</p>}
      {result?.noKitsu && <p className="hint">Os add-ons não conseguem buscar este anime (ele não está no Kitsu).</p>}
      {result?.noAddon && (
        <p className="hint">
          Nenhum add-on seu busca filmes e séries. Adicione o Torrentio {isTv() ? 'em Ajustes' : <>na página <a href="#/torrents">Torrents</a></>}.
        </p>
      )}
      {result?.failed.map((name) => (
        <p key={name} className="hint">
          {name} não respondeu agora.
        </p>
      ))}
      {result?.limited?.map((name) => (
        <p key={name} className="hint">
          {name} recebeu pedidos demais e bloqueou por um tempo. Tente mais tarde.
        </p>
      ))}
      {result && !result.noAddon && ranked.length === 0 && <p className="hint">Nenhuma versão encontrada.</p>}
      {noDub && <p className="hint">Nenhuma versão dublada encontrada; tocando legendado.</p>}
      {ranked.length > 0 && (
        <ul className="version-list">
          {(all ? ranked : ranked.slice(0, SHOWN)).map(({ version: v, reasons }, i) => {
            const link = v.magnet ?? v.torrentUrl
            const playing = v.key === currentKey
            return (
              <li key={v.key} className={`version${i === 0 ? ' version-best' : ''}`}>
                <div className="version-text">
                  <span className="version-title">
                    {i === 0 && <span className="chip chip-best">★ Melhor</span>} <span className="chip">{v.source}</span>{' '}
                    {v.title}
                  </span>
                  {reasons.length > 0 && <span className="version-why">{reasons.join(' · ')}</span>}
                  {v.details.length > 0 && <span className="version-meta">{v.details.join(' · ')}</span>}
                </div>
                {playing ? (
                  <span className="chip">Tocando</span>
                ) : canPlay || v.url ? (
                  <button
                    className="btn btn-small btn-primary"
                    disabled={busy}
                    aria-label={`Assistir ${v.title}`}
                    onClick={() => onWatch(v)}
                  >
                    ▶ Assistir
                  </button>
                ) : (
                  link && (
                    <a className="btn btn-small" href={link}>
                      Abrir no cliente de torrent
                    </a>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!all && ranked.length > SHOWN && (
        <button className="btn btn-small versions-more" onClick={() => setAll(true)}>
          Mostrar as outras {ranked.length - SHOWN} versões
        </button>
      )}
    </div>
  )
}

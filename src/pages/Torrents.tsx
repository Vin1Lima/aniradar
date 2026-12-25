import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import AddonManager from '../components/AddonManager'
import ExtensionSources from '../components/ExtensionSources'
import { EXTENSIONS_ON } from '../lib/addons'
import Playback from '../components/Playback'
import { desktop } from '../lib/desktop'
import { formatBytes, parseFeed } from '../lib/feed'
import type { Feed, FeedItem } from '../lib/feed'
import { addFeed, getDefaultFeed, loadFeeds, removeFeed, setDefaultFeed } from '../lib/feeds'
import type { SavedFeed } from '../lib/feeds'
import { addTorrent, fetchFeedText, helperOnline, removeTorrent } from '../lib/helper'
import { parseMagnet } from '../lib/magnet'
import { QUERY_MARK, feedUrlFor } from '../lib/match'

interface Active {
  infoHash: string
  title: string
  link?: string
}

interface LoadedFeed extends Feed {
  /** presente quando o feed veio de um endereço (pode ser salvo) */
  url?: string
}

const ONLINE_CHECK_MS = 5000

export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60000)
  if (!Number.isFinite(minutes) || minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.floor(hours / 24)
  return days < 60 ? `há ${days} d` : new Date(iso).toLocaleDateString('pt-BR')
}

function isHttpUrl(text: string) {
  try {
    const u = new URL(text)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

function messageOf(err: unknown) {
  return err instanceof Error && err.message ? err.message : 'Algo deu errado.'
}

export default function Torrents() {
  const [online, setOnline] = useState<boolean | null>(null)
  const [input, setInput] = useState('')
  const [feed, setFeed] = useState<LoadedFeed | null>(null)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<SavedFeed[]>(() => loadFeeds(localStorage))
  const [defaultFeed, setDefault] = useState<string | null>(() => getDefaultFeed(localStorage))
  const autoOpened = useRef(false)
  const [active, setActive] = useState<Active | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const activeRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  // o ajudante pode ser ligado ou desligado com a página aberta
  useEffect(() => {
    let alive = true
    const check = () => helperOnline().then((ok) => alive && setOnline(ok))
    void check()
    const timer = setInterval(check, ONLINE_CHECK_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  // sair da página ou fechar a aba para o download na hora
  useEffect(() => {
    const stop = () => {
      if (activeRef.current) void removeTorrent(activeRef.current)
      activeRef.current = null
    }
    mountedRef.current = true
    window.addEventListener('pagehide', stop)
    return () => {
      mountedRef.current = false
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])

  const items = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return q ? (feed?.items ?? []).filter((i) => i.title.toLowerCase().includes(q)) : (feed?.items ?? [])
  }, [feed, filter])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  function showFeed(xml: string, url?: string) {
    setFeed({ ...parseFeed(xml), url })
    setFilter('')
  }

  async function watch(source: { magnet: string } | { url: string } | File, title: string, link?: string) {
    if (!(await helperOnline())) {
      setOnline(false)
      throw new Error('O ajudante está desligado. Ligue com "npm run torrent" e tente de novo.')
    }
    setOnline(true)
    const infoHash = await addTorrent(source)
    if (!mountedRef.current) {
      // a pessoa saiu da página enquanto o ajudante abria o torrent
      void removeTorrent(infoHash)
      return
    }
    activeRef.current = infoHash
    setActive({ infoHash, title, link })
    window.scrollTo?.({ top: 0, behavior: 'smooth' })
  }

  async function loadFeedUrl(template: string) {
    // um endereço com {q} é de busca: aqui ele abre sem termo (os lançamentos mais novos)
    const url = feedUrlFor(template, '')
    let xml: string
    if (await helperOnline()) {
      setOnline(true)
      xml = await fetchFeedText(url)
    } else {
      setOnline(false)
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error()
        xml = await res.text()
      } catch {
        throw new Error('Este site não deixa o app ler o feed. Ligue o ajudante ou cole o XML aqui.')
      }
    }
    showFeed(xml, template)
  }

  function read(text: string) {
    const value = text.trim()
    if (!value || busy) return
    void run(async () => {
      if (/^magnet:/i.test(value)) {
        const magnet = parseMagnet(value)
        if (!magnet) throw new Error('Esse link magnet não é válido.')
        await watch({ magnet: value }, magnet.name ?? 'Magnet', value)
      } else if (value.startsWith('<')) {
        showFeed(value)
      } else if (isHttpUrl(value)) {
        await loadFeedUrl(value)
      } else {
        throw new Error('Cole o endereço de um feed (http ou https), um link magnet ou o XML do feed.')
      }
    })
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    read(input)
  }

  function onFile(file: File | undefined) {
    if (!file || busy) return
    void run(async () => {
      if (/\.torrent$/i.test(file.name)) await watch(file, file.name.replace(/\.torrent$/i, ''))
      else showFeed(await file.text())
    })
  }

  function stop() {
    if (activeRef.current) void removeTorrent(activeRef.current)
    activeRef.current = null
    setActive(null)
  }

  async function copy(item: FeedItem) {
    const text = item.magnet ?? item.torrentUrl ?? ''
    try {
      await navigator.clipboard.writeText(text)
      setCopied(item.id)
      setTimeout(() => setCopied((id) => (id === item.id ? null : id)), 1500)
    } catch {
      setError('Não consegui copiar. Copie pelo botão direito no link.')
    }
  }

  const feedIsSaved = !!feed?.url && saved.some((f) => f.url === feed.url)
  const feedIsDefault = !!feed?.url && feed.url === defaultFeed

  function toggleDefault() {
    if (!feed?.url) return
    if (feedIsDefault) {
      setDefaultFeed(localStorage, null)
      setDefault(null)
      return
    }
    setSaved(addFeed(localStorage, { url: feed.url, title: feed.title }))
    setDefaultFeed(localStorage, feed.url)
    setDefault(feed.url)
  }

  // abre o feed padrão uma vez ao entrar; se falhar, fica o erro, sem nova tentativa sozinha
  useEffect(() => {
    if (autoOpened.current) return
    autoOpened.current = true
    const url = getDefaultFeed(localStorage)
    if (url) {
      setInput(url)
      read(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="page">
      <div className="torrent-head">
        <h1 className="page-title">Torrents</h1>
        <span className={`helper-status ${online ? 'on' : 'off'}`} role="status">
          {online === null ? 'Procurando o ajudante…' : online ? 'Ajudante ligado' : 'Ajudante desligado'}
        </span>
      </div>

      <form className="filters torrent-form" onSubmit={onSubmit}>
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Endereço do feed, link magnet ou XML colado"
          aria-label="Endereço do feed, link magnet ou XML colado"
        />
        <button className="btn btn-primary" disabled={busy || !input.trim()}>
          {busy ? 'Lendo…' : 'Ler'}
        </button>
        <label className="btn">
          Abrir arquivo .xml / .torrent
          <input
            type="file"
            accept=".torrent,.xml,.rss,.atom,application/x-bittorrent,text/xml,application/xml"
            hidden
            onChange={(e) => {
              onFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </form>

      {saved.length > 0 && (
        <div className="chips" aria-label="Feeds salvos">
          {saved.map((f) => (
            <span className="chip saved-feed" key={f.url}>
              <button title={f.url} disabled={busy} onClick={() => read(f.url)}>
                {f.url === defaultFeed ? `★ ${f.title}` : f.title}
              </button>
              <button
                aria-label={`Remover ${f.title}`}
                onClick={() => {
                  setSaved(removeFeed(localStorage, f.url))
                  setDefault(getDefaultFeed(localStorage))
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {error && (
        <div className="error-box" role="alert">
          <p>{error}</p>
        </div>
      )}

      {online === false && !desktop() && (
        <div className="helper-off">
          <p>
            <strong>Para assistir aqui, ligue o ajudante.</strong> Na pasta do projeto, rode{' '}
            <code>npm run torrent</code> e deixe a janela aberta. Ele baixa o torrent no seu PC e entrega o vídeo
            para esta página.
          </p>
          <p>Sem ele, dá para ler feeds colados e abrir os itens no seu cliente de torrent.</p>
        </div>
      )}

      {active && <Playback active={active} onStop={stop} />}

      {feed && (
        <section aria-label="Itens do feed">
          <div className="torrent-feed-head">
            <h2 className="section-title">
              {feed.title} <span className="count">({feed.items.length})</span>
            </h2>
            {feed.url && (
              <div className="torrent-feed-actions">
                {!feedIsSaved && (
                  <button
                    className="btn btn-small"
                    onClick={() => setSaved(addFeed(localStorage, { url: feed.url!, title: feed.title }))}
                  >
                    + Salvar feed
                  </button>
                )}
                <button className="btn btn-small" onClick={toggleDefault}>
                  {feedIsDefault ? 'Não abrir mais sozinho' : '★ Abrir sempre este feed'}
                </button>
              </div>
            )}
          </div>

          {feed.items.length === 0 ? (
            <p className="hint">Este feed não tem nenhum item com torrent ou magnet.</p>
          ) : (
            <>
              <div className="filters">
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filtrar pelo título"
                  aria-label="Filtrar pelo título"
                />
              </div>
              {items.length === 0 && <p className="hint">Nenhum item com esse texto.</p>}
              <ul className="torrent-list">
                {items.map((item) => {
                  const link = item.magnet ?? item.torrentUrl!
                  const meta = [
                    item.size !== undefined ? formatBytes(item.size) : null,
                    item.seeders !== undefined ? `${item.seeders} seeds` : null,
                    item.leechers !== undefined ? `${item.leechers} leechers` : null,
                    item.date ? timeAgo(item.date) : null,
                  ].filter(Boolean)
                  return (
                    <li key={item.id} className="torrent-item">
                      <div className="torrent-item-text">
                        <span className="torrent-item-title">{item.title}</span>
                        {meta.length > 0 && <span className="torrent-item-meta">{meta.join(' · ')}</span>}
                      </div>
                      <div className="torrent-item-actions">
                        {online ? (
                          <button
                            className="btn btn-small btn-primary"
                            disabled={busy}
                            onClick={() =>
                              void run(() =>
                                watch(item.magnet ? { magnet: item.magnet } : { url: item.torrentUrl! }, item.title, link),
                              )
                            }
                          >
                            ▶ Assistir
                          </button>
                        ) : (
                          <a className="btn btn-small" href={link}>
                            Abrir no cliente de torrent
                          </a>
                        )}
                        <button className="btn btn-small" onClick={() => void copy(item)}>
                          {copied === item.id ? 'Copiado!' : item.magnet ? 'Copiar magnet' : 'Copiar link do .torrent'}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>
      )}

      <AddonManager />
      {EXTENSIONS_ON && <ExtensionSources />}

      {!feed && !active && (
        <p className="hint">
          Cole o endereço de um feed RSS/Atom de torrents, um link magnet, ou abra um arquivo .torrent. Nenhuma
          fonte vem ligada: você escolhe o que ler. O feed marcado com ★ também é usado na lista de episódios de
          cada anime; se o site aceita busca no endereço, ponha <code>{QUERY_MARK}</code> no lugar do termo (por
          exemplo <code>…&amp;q={QUERY_MARK}</code>) e o app troca pelo nome do anime.
        </p>
      )}
    </div>
  )
}

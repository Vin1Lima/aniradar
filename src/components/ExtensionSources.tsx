import { useCallback, useEffect, useState } from 'react'
import { desktop } from '../lib/desktop'
import { installSource, listSources, removeSource } from '../lib/extensions'
import type { ExtensionSource, ExtensionsAppState, SourceList } from '../lib/extensions'

const reason = (err: unknown) => (err instanceof Error && err.message ? err.message : 'algo deu errado')

/** Instala ou atualiza o app à parte que roda as fontes. */
function HelperApp({ app }: { app: ExtensionsAppState }) {
  const outdated = app.status === 'outdated'
  const waiting = app.status === 'downloading' || app.status === 'installing'
  return (
    <div className="source-app">
      <p className="hint">
        {outdated
          ? 'Há uma versão nova do ViStream Extensões, o aplicativo que roda as fontes.'
          : 'As fontes rodam num aplicativo à parte, o ViStream Extensões (cerca de 8 MB), que não tem acesso à sua conta. O Android vai pedir para você confirmar a instalação.'}
      </p>
      <button className="btn btn-primary" disabled={waiting} onClick={() => void desktop()?.extensions?.install()}>
        {app.status === 'downloading'
          ? `Baixando… ${app.percent ?? 0}%`
          : app.status === 'installing'
            ? 'Instalando…'
            : `${outdated ? 'Atualizar' : 'Instalar'} ViStream Extensões`}
      </button>
      {app.status === 'installing' && <p className="hint">Confirme no aviso do Android.</p>}
      {app.error && (
        <p className="source-error" role="alert">
          {app.error}
        </p>
      )}
    </div>
  )
}

/** No celular, escolhe em quais sites brasileiros o ViStream procura. */
export default function ExtensionSources() {
  const [app, setApp] = useState<ExtensionsAppState | null>(null)
  const [list, setList] = useState<SourceList | null>(null)
  const [adults, setAdults] = useState(false)
  /** a fonte sendo instalada ou removida: uma por vez */
  const [busy, setBusy] = useState<{ pkg: string; text: string } | null>(null)
  /** sem pkg, a falha é da lista inteira */
  const [error, setError] = useState<{ pkg?: string; text: string } | null>(null)
  /** as que já estavam instaladas ao abrir vêm primeiro; depois a ordem não muda, para a linha não fugir do dedo */
  const [first, setFirst] = useState<string[] | null>(null)
  const [done, setDone] = useState('')

  const load = useCallback(async () => {
    try {
      const got = await listSources()
      setList(got)
      setFirst((f) => f ?? got.fontes?.filter((s) => s.instalada).map((s) => s.pkg) ?? [])
      setError(null)
    } catch (err) {
      setError({ text: `Não deu para abrir a lista de fontes: ${reason(err)}.` })
    }
  }, [])

  useEffect(() => {
    const extensions = desktop()?.extensions
    if (!extensions) return
    let heard = false
    const off = extensions.onState((s) => {
      heard = true
      setApp(s)
    })
    // um aviso que chegou enquanto se perguntava é mais novo que a resposta
    void extensions.state().then((s) => !heard && setApp(s))
    return () => {
      heard = true
      off()
    }
  }, [])

  const status = app?.status
  useEffect(() => {
    if (status === 'ready' || status === 'outdated') void load()
    if (status === 'missing') {
      setList(null)
      setError(null)
    }
  }, [status, load])

  async function change(s: ExtensionSource, action: 'instalar' | 'atualizar' | 'remover') {
    setBusy({ pkg: s.pkg, text: { instalar: 'Instalando…', atualizar: 'Atualizando…', remover: 'Removendo…' }[action] })
    setError(null)
    setDone('')
    try {
      if (action === 'remover') {
        await removeSource(s.pkg)
        // sem buscar a lista de novo: remover tem que funcionar até sem internet
        const off = { ...s, instalada: false, atualizar: false, erro: undefined }
        setList((l) => l && { ...l, fontes: l.fontes.map((x) => (x.pkg === s.pkg ? off : x)) })
      } else {
        await installSource(s.pkg)
        await load()
      }
      setDone(`${s.nome} ${{ instalar: 'instalada', atualizar: 'atualizada', remover: 'removida' }[action]}.`)
    } catch (err) {
      setError({ pkg: s.pkg, text: `Não deu para ${action}: ${reason(err)}.` })
    } finally {
      setBusy(null)
    }
  }

  if (!app || status === 'unsupported') return null
  const usable = status === 'ready' || status === 'outdated'

  const sources = list?.fontes ?? []
  const hidden = sources.filter((s) => s.adulto && !s.instalada).length
  const rank = (s: ExtensionSource) => Number(!!first?.includes(s.pkg))
  // as +18 só entram quando a pessoa pede
  const shown = sources
    .filter((s) => s.instalada || !s.adulto || adults)
    .sort((a, b) => rank(b) - rank(a))

  return (
    <section className="addons" aria-label="Fontes em português">
      <h2 className="section-title">Fontes em português</h2>
      <p className="hint">
        Sites brasileiros onde o ViStream procura cada episódio, dublado ou legendado. O que elas acham aparece em
        “▶ Assistir”, junto com os add-ons. São feitas por outras pessoas (repositório Yūzōnō) e podem parar de
        funcionar quando o site muda.
      </p>
      {status !== 'ready' && <HelperApp app={app} />}
      {usable && !list && !error && <p className="hint">Buscando a lista de fontes…</p>}
      {error && !error.pkg && (
        <div className="error-box" role="alert">
          <p>{error.text}</p>
          {!list && (
            <button className="btn" onClick={() => void load()}>
              Tentar de novo
            </button>
          )}
        </div>
      )}
      {list?.aviso && <p className="hint">Só as instaladas aparecem agora: {list.aviso}.</p>}
      <p className="sr-only" role="status">
        {done}
      </p>
      {shown.length > 0 && (
        <ul className="torrent-list">
          {shown.map((s) => {
            const mine = busy?.pkg === s.pkg
            return (
              <li key={s.pkg} className="torrent-item source-item">
                <div className="torrent-item-text">
                  <span className="torrent-item-title">{s.nome}</span>
                  <span className="torrent-item-meta">
                    {[
                      s.instalada ? 'Instalada' : null,
                      s.versao && `versão ${s.versao}`,
                      s.adulto ? 'pode ter conteúdo +18' : null,
                      s.erro ? `não abriu: ${s.erro}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {error?.pkg === s.pkg && (
                    <span className="source-error" role="alert">
                      {error.text}
                    </span>
                  )}
                </div>
                <div className="torrent-item-actions">
                  {mine ? (
                    <button className="btn btn-small" disabled>
                      {busy.text}
                    </button>
                  ) : (
                    <>
                      {(!s.instalada || s.atualizar) && (
                        <button
                          className="btn btn-small btn-primary"
                          disabled={!!busy}
                          aria-label={`${s.instalada ? 'Atualizar' : 'Instalar'} ${s.nome}`}
                          onClick={() => void change(s, s.instalada ? 'atualizar' : 'instalar')}
                        >
                          {s.instalada ? 'Atualizar' : 'Instalar'}
                        </button>
                      )}
                      {s.instalada && (
                        <button
                          className="btn btn-small"
                          disabled={!!busy}
                          aria-label={`Remover ${s.nome}`}
                          onClick={() => void change(s, 'remover')}
                        >
                          Remover
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {hidden > 0 && (
        <label className="account-toggle source-adults">
          <input type="checkbox" checked={adults} onChange={(e) => setAdults(e.target.checked)} />
          Tenho 18 anos ou mais: mostrar também {hidden === 1 ? 'a fonte que pode' : `as ${hidden} fontes que podem`} ter
          conteúdo +18
        </label>
      )}
    </section>
  )
}

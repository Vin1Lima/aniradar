import { useCallback, useEffect, useState } from 'react'
import { hasExtensions, installSource, listSources, removeSource } from '../lib/extensions'
import type { ExtensionSource, SourceList } from '../lib/extensions'

const reason = (err: unknown) => (err instanceof Error && err.message ? err.message : 'algo deu errado')

/** No celular, escolhe em quais sites brasileiros o ViStream procura. Some sem o app ajudante. */
export default function ExtensionSources() {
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
    if (hasExtensions()) void load()
  }, [load])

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

  if (!hasExtensions() || (list && !list.instalado) || (!list && !error)) return null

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

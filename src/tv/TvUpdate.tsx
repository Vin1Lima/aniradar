import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { restart } from './tizen'
import { useTv } from './tv'
import { findUpdate, installUpdate } from './update'
import type { TvUpdate as Update } from './update'

const PC_KEY = 'vistream:tv-update-pc'

function useInstall(update: Update | null) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const install = useCallback(() => {
    if (!update) return
    setBusy(true)
    setError(null)
    installUpdate(update).then(restart, (err: Error) => {
      setError(err.message)
      setBusy(false)
    })
  }, [update])
  return { busy, error, install }
}

function Ask({ update, onClose }: { update: Update; onClose: () => void }) {
  const { keys, focus } = useTv()
  const { busy, error, install } = useInstall(update)
  useEffect(() => {
    focus.ensure()
    return keys.push((key) => {
      if (key !== 'back') return false
      if (!busy) onClose()
      return true
    })
  }, [keys, focus, busy, onClose])
  return (
    <div className="tv-dim">
      <div className="tv-ask" role="dialog" aria-label="Atualização do ViStream" data-scope>
        <h2>{busy ? `Baixando o ViStream ${update.version}…` : `ViStream ${update.version} disponível`}</h2>
        {update.byPc ? (
          <p>Esta versão mexe em partes que a TV não troca sozinha. Instale o pacote novo quando puder, do mesmo jeito que instalou o app (pelo celular ou pelo PC); até lá, tudo continua funcionando.</p>
        ) : busy ? (
          <p role="status">O ViStream reabre sozinho na versão nova.</p>
        ) : (
          <p>{error ?? 'Quer atualizar agora? Leva menos de um minuto, e sua lista continua como está.'}</p>
        )}
        {!busy && !update.byPc && (
          <button className="btn btn-primary" onClick={install}>
            {error ? 'Tentar de novo' : 'Atualizar agora'}
          </button>
        )}
        {!busy && (
          <button className="btn" onClick={onClose}>
            {update.byPc ? 'Entendi' : 'Agora não'}
          </button>
        )}
      </div>
    </div>
  )
}

/** Ao abrir o app: há versão nova? Pergunta, mas nunca por cima de um vídeo. */
export default function TvUpdate() {
  const { store } = useTv()
  const [update, setUpdate] = useState<Update | null>(null)
  const session = useSyncExternalStore(store.subscribe, () => store.get().session)

  useEffect(() => {
    // abriu bem: o start.js não precisa mais voltar para a versão anterior
    const well = setTimeout(() => window.vistreamTv?.ok(), 3000)
    let alive = true
    findUpdate().then(
      (u) => {
        if (alive && u && !(u.byPc && localStorage.getItem(PC_KEY) === u.version)) setUpdate(u)
      },
      () => {}, // sem internet: procura na próxima vez
    )
    return () => {
      alive = false
      clearTimeout(well)
    }
  }, [])

  const close = useCallback(() => {
    // a que depende do PC é avisada uma vez só; a outra, a cada abertura
    if (update?.byPc) localStorage.setItem(PC_KEY, update.version)
    setUpdate(null)
  }, [update])
  return update && !session ? <Ask update={update} onClose={close} /> : null
}

/** Em Ajustes: a versão aberta e o botão de procurar agora. */
export function TvUpdateStatus() {
  const [update, setUpdate] = useState<Update | null>(null)
  const [text, setText] = useState<string | null>(null)
  const { busy, error, install } = useInstall(update)
  const search = () => {
    setText('Procurando…')
    findUpdate().then(
      (u) => {
        setUpdate(u && !u.byPc ? u : null)
        setText(!u ? 'Você está na versão mais recente.' : u.byPc ? `A versão ${u.version} precisa ser instalada de novo, pelo celular ou pelo PC.` : `A versão ${u.version} está disponível.`)
      },
      () => setText('Não consegui procurar agora. Confira a internet da TV.'),
    )
  }
  return (
    <>
      <p className="hint" role="status">
        ViStream {window.vistreamTv?.version ?? ''}
        {busy ? ' · Baixando a versão nova…' : error || text ? ` · ${error ?? text}` : ''}
      </p>
      <button className="btn" disabled={busy} onClick={update ? install : search}>
        {update ? 'Atualizar agora' : 'Procurar atualização'}
      </button>
    </>
  )
}

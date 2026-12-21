import { useEffect, useState } from 'react'
import { desktop } from '../lib/desktop'
import type { UpdateState } from '../lib/updateState'

/** Estado da atualização automática do app de desktop (null no site). */
export function useUpdates(): UpdateState | null {
  const [state, setState] = useState<UpdateState | null>(null)
  useEffect(() => {
    const updates = desktop()?.updates
    if (!updates) return
    let alive = true
    void updates.state().then((s) => alive && setState(s))
    const off = updates.onState(setState)
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}

/** Aviso no topo: versão nova baixando e, quando pronta, o botão de reiniciar. */
export default function UpdateBanner() {
  const state = useUpdates()
  const [busy, setBusy] = useState(false)
  const [later, setLater] = useState(false)
  if (!state || later) return null

  if (state.status === 'downloading') {
    return (
      <p className="update-banner update-banner-quiet" role="status">
        Baixando o ViStream {state.version}
        {typeof state.percent === 'number' ? ` (${state.percent}%)` : ''}…
      </p>
    )
  }
  if (state.status !== 'ready') return null
  return (
    <section className="update-banner" aria-label="Atualização do ViStream">
      <p>
        <strong>ViStream {state.version} pronto para instalar.</strong>
        <span>O app fecha, se atualiza e abre de novo em alguns segundos. Se preferir, instala sozinho quando você fechar.</span>
      </p>
      <div className="update-actions">
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void desktop()?.updates?.install()
          }}
        >
          {busy ? 'Reiniciando…' : 'Reiniciar e atualizar'}
        </button>
        <button className="btn" onClick={() => setLater(true)}>
          Depois
        </button>
      </div>
    </section>
  )
}

/** Versão instalada e o botão de procurar agora (em Minha conta). */
export function UpdateStatus() {
  const state = useUpdates()
  const [busy, setBusy] = useState(false)
  if (!state) return null
  const text: Record<UpdateState['status'], string> = {
    disabled: 'Rodando pelo código: a atualização automática só vale no app instalado.',
    idle: 'O app procura versões novas sozinho a cada 4 horas.',
    checking: 'Procurando versão nova…',
    latest: 'Você está na versão mais recente.',
    downloading: `Baixando a versão ${state.version ?? ''}${typeof state.percent === 'number' ? ` (${state.percent}%)` : ''}…`,
    ready: `Versão ${state.version ?? ''} baixada: reinicie para instalar.`,
    error: 'Não deu para procurar agora (sem internet?). O app tenta de novo sozinho.',
  }
  return (
    <section className="account-section" aria-labelledby="conta-app">
      <h2 id="conta-app">Aplicativo</h2>
      <p>
        ViStream {state.current}. {text[state.status]}
      </p>
      {state.status === 'ready' ? (
        <button className="btn btn-primary" onClick={() => void desktop()?.updates?.install()}>
          Reiniciar e atualizar
        </button>
      ) : (
        state.status !== 'disabled' && (
          <button
            className="btn"
            disabled={busy || state.status === 'checking' || state.status === 'downloading'}
            onClick={async () => {
              setBusy(true)
              await desktop()?.updates?.check()
              setBusy(false)
            }}
          >
            Procurar atualização
          </button>
        )
      )}
    </section>
  )
}

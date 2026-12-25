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

/**
 * Aviso de versão nova, no canto da tela: pergunta se a pessoa quer atualizar. Aceitando, baixa,
 * mostra o andamento e reinicia o app na versão nova. "Agora não" pergunta de novo na próxima abertura.
 */
export default function UpdatePrompt() {
  const state = useUpdates()
  const [dismissed, setDismissed] = useState<string | null>(null)
  if (!state?.version) return null
  const { status, version } = state
  // erro depois de começar a baixar (percent definido): oferece tentar de novo
  const asked = status === 'available' || (status === 'error' && state.percent !== undefined)
  if (!asked && status !== 'downloading' && status !== 'ready') return null
  if (dismissed === version && status !== 'downloading') return null
  // no celular quem instala é o Android, que pede confirmação; o app não reinicia sozinho
  const android = desktop()?.platform === 'android'
  // no PC o app não reinicia no meio de um episódio: espera o player fechar
  const afterDownload = android
    ? 'o Android pede para confirmar a instalação'
    : 'o app reinicia sozinho na versão nova. Com um vídeo aberto, ele espera você fechar o player'
  // no PC, erro com tudo baixado (100%): o que falhou foi abrir o instalador, não o download
  const installFailed = !android && status === 'error' && state.percent === 100

  return (
    <section className="update-prompt" role="dialog" aria-label="Atualização do ViStream">
      <p className="update-prompt-title">
        {status === 'downloading'
          ? `Baixando o ViStream ${version}…`
          : status === 'ready'
            ? android
              ? `ViStream ${version} pronto para instalar`
              : `Instalando o ViStream ${version}…`
            : `ViStream ${version} disponível`}
      </p>
      {status === 'downloading' ? (
        <>
          <div className="update-progress" role="progressbar" aria-valuenow={state.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${state.percent ?? 0}%` }} />
          </div>
          <p className="update-prompt-text">
            {state.percent ?? 0}%. Quando terminar, {afterDownload}.
          </p>
        </>
      ) : status === 'ready' ? (
        android ? (
          <>
            <p className="update-prompt-text">Confirme a instalação na janela do Android.</p>
            <div className="update-actions">
              <button className="btn btn-primary" onClick={() => void desktop()?.updates?.install()}>
                Instalar
              </button>
            </div>
          </>
        ) : (
          <p className="update-prompt-text">O app fecha e abre de novo em alguns segundos.</p>
        )
      ) : (
        <>
          <p className="update-prompt-text">
            {installFailed
              ? 'A versão nova foi baixada, mas a instalação não começou. Quer tentar de novo?'
              : status === 'error'
                ? 'O download parou (sem internet?). Quer tentar de novo?'
                : android
                  ? `Você está na versão ${state.current}. Quer atualizar agora? O app baixa a versão nova e o Android pede para confirmar a instalação.`
                  : `Você está na versão ${state.current}. Quer atualizar agora? O app baixa a versão nova e reinicia sozinho.`}
          </p>
          <div className="update-actions">
            <button className="btn btn-primary" onClick={() => void desktop()?.updates?.download()}>
              Atualizar agora
            </button>
            <button className="btn" onClick={() => setDismissed(version)}>
              Agora não
            </button>
          </div>
        </>
      )}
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
    idle: 'O app procura versões novas sempre que abre.',
    checking: 'Procurando versão nova…',
    latest: 'Você está na versão mais recente.',
    available: `A versão ${state.version ?? ''} está disponível.`,
    downloading: `Baixando a versão ${state.version ?? ''}${typeof state.percent === 'number' ? ` (${state.percent}%)` : ''}…`,
    ready: `Versão ${state.version ?? ''} baixada: instalando.`,
    error: 'Não deu para procurar agora (sem internet?). O app tenta de novo na próxima abertura.',
  }
  return (
    <section className="account-section" aria-labelledby="conta-app">
      <h2 id="conta-app">Aplicativo</h2>
      <p>
        ViStream {state.current}. {text[state.status]}
      </p>
      {state.status === 'available' ? (
        <button className="btn btn-primary" onClick={() => void desktop()?.updates?.download()}>
          Atualizar para a {state.version}
        </button>
      ) : (
        state.status !== 'disabled' &&
        state.status !== 'ready' && (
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

import { useState } from 'react'
import { useAccount } from '../lib/account/AccountProvider'

/** Pergunta, a quem entrou, se leva para a conta os dados de antes das contas deste computador. */
export default function LegacyPrompt() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!acc.account || !acc.sync?.legacy || acc.legacyDismissed) return null
  return (
    <section className="legacy-prompt" aria-label="Dados deste computador">
      <p>
        <strong>Levar a lista e o progresso deste computador para esta conta?</strong>
        <span>Eles se juntam ao que a conta já tem; nada se perde.</span>
        {error && <span role="alert">{error}</span>}
      </p>
      <div className="legacy-actions">
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(await acc.adoptLegacy())
            setBusy(false)
          }}
        >
          Levar para esta conta
        </button>
        <button className="btn" onClick={acc.dismissLegacy}>
          Agora não
        </button>
      </div>
    </section>
  )
}

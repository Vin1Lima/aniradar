import { useEffect, useState } from 'react'
import type { PartyState } from '../lib/party'

export type PartyAction = 'start' | 'stop' | 'copy'

const COPIED_MS = 3000
const VIDEO: Record<PartyState['video'], string> = {
  none: 'Abra um vídeo para a sala começar.',
  preparing: 'Preparando o vídeo…',
  ready: '',
  slow: 'Este PC não está dando conta de preparar o vídeo a tempo. Pause um pouco para ele alcançar.',
  failed: 'Não consegui preparar este vídeo para o Discord. Tente outra versão.',
}

const people = (n: number) => (n === 0 ? 'Ninguém na sala ainda.' : `${n} ${n === 1 ? 'pessoa' : 'pessoas'} na sala.`)

/** Painel do player: abrir a sala, passar o endereço e ver quem está assistindo. */
export default function PartyMenu({ state, onAction }: { state: PartyState; onAction: (a: PartyAction) => void }) {
  const [copied, setCopied] = useState(false)
  const { status, address } = state
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(t)
  }, [copied])

  return (
    <div className="vp-menu vp-party" role="dialog" aria-label="Assistir no Discord" onClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <h3>Assistir no Discord</h3>
      {(status === 'off' || status === 'error') && (
        <>
          {status === 'error' && <p role="alert">{state.message}</p>}
          <p>Seus amigos assistem pela atividade do Discord, sem instalar nada. Tocar, pausar e avançar aqui vale para todos.</p>
          <p className="vp-party-hint">O vídeo sai do seu PC com o áudio e a legenda escolhidos agora, e usa uns 5 Mbps de envio por pessoa.</p>
          <button className="btn btn-primary" onClick={() => onAction('start')}>
            {status === 'error' ? 'Tentar de novo' : 'Abrir a sala'}
          </button>
        </>
      )}
      {status === 'starting' && (
        <>
          <p role="status">Abrindo a sala…</p>
          <button className="btn" onClick={() => onAction('stop')}>
            Cancelar
          </button>
        </>
      )}
      {status === 'on' && (
        <>
          <p role="status">
            {people(state.viewers)} {VIDEO[state.video]}
          </p>
          {state.fixed ? (
            <p>No canal de voz, comece a atividade. Ela acha esta sala sozinha, e seus amigos entram por ela.</p>
          ) : (
            <>
              {state.fixed === false && (
                <p>Não consegui avisar a atividade desta sala. Desta vez, cole o endereço à mão.</p>
              )}
              <code>{address}</code>
              <button
                className="btn btn-primary"
                onClick={() => {
                  onAction('copy')
                  setCopied(true)
                }}
              >
                {copied ? 'Endereço copiado' : 'Copiar o endereço'}
              </button>
              <ol>
                <li>
                  No{' '}
                  <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">
                    portal do Discord
                  </a>
                  , abra o seu aplicativo e entre em Activities, URL Mappings.
                </li>
                <li>Cole o endereço em Target, na linha do prefixo /, e salve.</li>
                <li>No canal de voz, comece a atividade. Seus amigos entram por ela.</li>
              </ol>
            </>
          )}
          <p className="vp-party-hint">{!state.fixed && 'O endereço muda a cada sala. '}Só assiste quem você deixar: o pedido aparece aqui no player.</p>
          <button className="btn" onClick={() => onAction('stop')}>
            Encerrar a sala
          </button>
        </>
      )}
    </div>
  )
}

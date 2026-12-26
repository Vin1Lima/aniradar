import { useState } from 'react'
import type { PartyState } from '../lib/party'
import { usePrefs } from '../lib/prefs'

export type PartyAction = 'start' | 'stop' | 'copy'

const VIDEO: Record<PartyState['video'], string> = {
  none: 'Abra um vídeo para a sala começar.',
  preparing: 'Preparando o vídeo…',
  ready: '',
  slow: 'Este PC não está dando conta de preparar o vídeo a tempo. Pause um pouco para ele alcançar.',
  failed: 'Não consegui preparar este vídeo para a sala. Tente outra versão.',
}

const people = (n: number) => (n === 0 ? 'Ninguém na sala ainda.' : `${n} ${n === 1 ? 'pessoa' : 'pessoas'} na sala.`)

/** Painel do player: abrir a sala e ver quem está assistindo. */
export default function PartyMenu({ state, onAction }: { state: PartyState; onAction: (a: PartyAction) => void }) {
  const [{ discordApp }] = usePrefs()
  const { status } = state
  const [copied, setCopied] = useState<string>()
  const copy = () => {
    onAction('copy')
    setCopied(state.link)
  }

  return (
    <div className="vp-menu vp-party" role="dialog" aria-label="Assistir com amigos" onClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <h3>Assistir com amigos</h3>
      {(status === 'off' || status === 'error') && (
        <>
          {status === 'error' && <p role="alert">{state.message}</p>}
          <p>Abra a sala e mande o link: seus amigos assistem pelo navegador, sem instalar nada. Tocar, pausar e avançar aqui vale para todos.</p>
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
          {state.link && (
            <>
              <button className="btn btn-primary" onClick={copy}>
                {copied === state.link ? 'Link copiado' : 'Copiar link'}
              </button>
              <p className="vp-party-hint">Quem tem o link entra direto. Ele para de funcionar quando você encerra a sala.</p>
            </>
          )}
          {!discordApp ? (
            <p className="vp-party-hint">Para usar também pela atividade do Discord, coloque o Application ID em Minha conta.</p>
          ) : state.fixed ? (
            <p>Pelo Discord: no canal de voz, comece a atividade. Ela acha esta sala sozinha, e só entra quem você deixar.</p>
          ) : state.fixed === false ? (
            <p role="alert">
              O link funciona, mas não consegui avisar a atividade do Discord. Veja se você está na sua conta e com
              internet, e se ninguém está com uma sala aberta usando o mesmo Application ID. Tento de novo em alguns
              minutos; para tentar já, encerre e abra a sala outra vez.
            </p>
          ) : (
            <p>Avisando a atividade do Discord…</p>
          )}
          <button className="btn" onClick={() => onAction('stop')}>
            Encerrar a sala
          </button>
        </>
      )}
    </div>
  )
}

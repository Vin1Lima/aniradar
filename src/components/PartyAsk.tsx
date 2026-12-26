/** Por cima do vídeo: uma atividade quer entrar na sala. Um pedido por vez. */
export default function PartyAsk({ asking, onAnswer }: { asking: number[]; onAnswer: (number: number, ok: boolean) => void }) {
  const [number] = asking
  if (number === undefined) return null
  return (
    <div className="vp-ask" role="group" aria-label="Pedido para entrar" onClick={(e) => e.stopPropagation()}>
      <p role="status">
        A atividade <strong>{number}</strong> quer entrar na sala.
        <span>Aceite só se o mesmo número aparece no Discord.</span>
      </p>
      <button className="btn btn-primary btn-small" onClick={() => onAnswer(number, true)}>
        Deixar entrar
      </button>
      <button className="btn btn-small" onClick={() => onAnswer(number, false)}>
        Recusar
      </button>
    </div>
  )
}

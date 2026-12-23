/** O que a pessoa procurou não existe: diz o quê e leva de volta ao início. */
export default function NotFound({ message }: { message: string }) {
  return (
    <div className="not-found">
      <p className="hint">{message}</p>
      <a className="btn" href="#/">
        Voltar ao início
      </a>
    </div>
  )
}

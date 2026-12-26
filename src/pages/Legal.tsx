import { useEffect, type ReactNode } from 'react'
import { CONTROLLER, LEGAL_UPDATED } from '../lib/legal'

export type LegalDoc = 'privacidade' | 'termos'

const TITLES: Record<LegalDoc, string> = {
  privacidade: 'Política de privacidade',
  termos: 'Termos de uso',
}

function Contact() {
  return CONTROLLER.email ? <a href={`mailto:${CONTROLLER.email}`}>{CONTROLLER.email}</a> : <>o e-mail de contato do ViStream</>
}

const who = () => CONTROLLER.name || 'o responsável pelo ViStream'

function Privacy() {
  return (
    <>
      <h2>Quem cuida dos seus dados</h2>
      <p>
        O controlador dos dados, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018, a LGPD), é {who()}. Para
        qualquer pedido sobre os seus dados, escreva para <Contact />. Respondemos em até 15 dias.
      </p>

      <h2>O que guardamos</h2>
      <ul>
        <li>
          <strong>Conta:</strong> nome, e-mail e senha. A senha fica cifrada; ninguém consegue lê-la, nem nós.
        </li>
        <li>
          <strong>Uso do app:</strong> a sua lista, onde você parou em cada vídeo, os últimos episódios que você assistiu
          de cada anime e série, os add-ons e os feeds que você adicionou e as suas preferências (como preferir dublado).
        </li>
        <li>
          <strong>Sala com amigos:</strong> só se você usar a sala pela atividade do Discord. O código do seu aplicativo do Discord fica
          nas suas preferências. Enquanto a sala está aberta, a conta guarda também o endereço dela e a hora. Ao encerrar,
          apagamos. Se o app fechar antes disso, o endereço deixa de valer em 10 minutos e é apagado quando você encerrar
          a próxima sala.
        </li>
        <li>
          <strong>Aceite:</strong> a data e a versão destes Termos e desta Política que você aceitou.
        </li>
        <li>
          <strong>Dados técnicos de acesso:</strong> o servidor de contas registra o endereço IP e a hora de cada entrada, por
          segurança.
        </li>
      </ul>
      <p>Não pedimos CPF, telefone, endereço nem dados de pagamento, e não usamos os dados para publicidade.</p>

      <h2>Para que usamos e por que podemos</h2>
      <p>
        Usamos esses dados só para fazer a conta funcionar: entrar, guardar a sua lista e o seu progresso e levar tudo para
        outros computadores. A base legal é a execução do contrato com você (art. 7º, V, da LGPD). Os registros de acesso
        são guardados para a segurança da conta (art. 7º, IX).
      </p>

      <h2>Com quem os dados ficam</h2>
      <p>
        As contas ficam no Supabase, um serviço de banco de dados que guarda os dados em nosso nome, em servidores nos
        Estados Unidos. Isso é uma transferência internacional de dados, feita para cumprir o contrato com você (art. 33,
        IX) e com as garantias de segurança do próprio serviço. Não vendemos nem passamos os seus dados para mais ninguém.
      </p>
      <p>
        Para mostrar o catálogo e tocar os vídeos, o app consulta serviços de terceiros (AniList, Cinemeta, YouTube,
        AniSkip, TheIntroDB e os add-ons e feeds que você escolher). Eles recebem o endereço IP do seu aparelho, como
        qualquer site que você abre, mas não recebem o seu nome nem o seu e-mail.
      </p>
      <p>
        AniSkip e TheIntroDB dizem onde ficam a abertura, a recapitulação e os créditos, para o botão de pular. Quando você
        abre um vídeo no app do PC ou do celular, o app pergunta a eles só pelo número do título (do MyAnimeList ou do IMDb),
        a temporada e o episódio.
      </p>
      <p>
        As fontes em português são opcionais. Quando você adiciona uma e abre um episódio, o app pede os nomes do anime ao
        Kitsu e procura por eles no site da fonte, que recebe esses nomes e o endereço IP do seu aparelho.
      </p>

      <p>
        Assistir com amigos também é opcional. Com a sala aberta, o nome e o vídeo saem do seu computador e passam pela
        Cloudflare até quem tem o link da sala. Pela atividade do Discord, passam pela Cloudflare e pelo Discord até quem
        você deixar entrar. Eles recebem o endereço IP de quem participa. O ViStream
        não guarda quem assistiu nem o que foi visto na sala.
      </p>

      <h2>Neste computador</h2>
      <p>
        O app guarda uma cópia da sua lista e do seu progresso neste computador, para abrir rápido e funcionar sem internet.
        Ao sair da conta, essa cópia é apagada. Não usamos cookies de rastreamento.
      </p>

      <h2>Por quanto tempo</h2>
      <p>
        Enquanto a conta existir. Ao excluir a conta em Minha conta, apagamos a conta e todos os dados dela na hora. Cópias
        de segurança do servidor somem sozinhas em até 7 dias.
      </p>

      <h2>Seus direitos</h2>
      <p>Pela LGPD (art. 18), você pode, a qualquer momento:</p>
      <ul>
        <li>saber quais dados temos e baixar uma cópia deles (em Minha conta, Baixar meus dados);</li>
        <li>corrigir o nome e o e-mail (em Minha conta);</li>
        <li>excluir a conta e todos os dados (em Minha conta, Excluir minha conta);</li>
        <li>saber com quem os dados são compartilhados (veja acima);</li>
        <li>retirar o aceite, o que encerra a conta;</li>
        <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD), em gov.br/anpd.</li>
      </ul>

      <h2>Menores de idade</h2>
      <p>O ViStream é para maiores de 18 anos. Se soubermos de uma conta de menor, ela será excluída.</p>

      <h2>Segurança</h2>
      <p>
        A ligação com o servidor é sempre cifrada, e cada conta só consegue ler e mudar os próprios dados. Se acontecer um
        incidente que possa trazer risco a você, avisamos você e a ANPD.
      </p>

      <h2>Mudanças</h2>
      <p>Se esta Política mudar de forma importante, o app pede o seu aceite de novo antes de continuar.</p>
    </>
  )
}

function Terms() {
  return (
    <>
      <h2>O que é o ViStream</h2>
      <p>
        O ViStream é um app gratuito para organizar e assistir animes, filmes e séries. Ele mostra catálogos públicos e toca
        vídeos de fontes que você mesmo escolhe: add-ons do Stremio, feeds e links. O ViStream não hospeda, não vende e não
        distribui nenhum vídeo.
      </p>

      <h2>A sua conta</h2>
      <ul>
        <li>Para criar uma conta, você precisa ter 18 anos ou mais e usar um e-mail seu.</li>
        <li>Guarde a sua senha. O que for feito com a sua conta é responsabilidade sua.</li>
        <li>Você pode excluir a conta quando quiser, em Minha conta.</li>
      </ul>

      <h2>Uso permitido</h2>
      <p>
        Você é responsável pelas fontes que adiciona e pelo que assiste. Use o ViStream só com conteúdo que você tem o
        direito de ver e respeite os direitos autorais e as leis do Brasil. É proibido usar o app para atacar, sobrecarregar
        ou invadir o serviço ou as contas de outras pessoas.
      </p>

      <h2>Serviços de terceiros</h2>
      <p>
        Os catálogos, os add-ons e os feeds são de terceiros, com regras próprias. Não controlamos o que eles mostram e não
        respondemos por eles.
      </p>

      <h2>Programas incluídos</h2>
      <p>
        No Windows, o ViStream vem com dois programas livres, sem mudanças: o <a href="https://mpv.io" target="_blank" rel="noreferrer">mpv</a>,
        que toca os vídeos (licença GNU GPL), e o{' '}
        <a href="https://github.com/cloudflare/cloudflared" target="_blank" rel="noreferrer">
          cloudflared
        </a>
        , que abre a sala com amigos (licença Apache 2.0). Os textos das licenças e os endereços do código-fonte ficam na
        pasta <code>resources\licencas</code>, onde o ViStream foi instalado.
      </p>

      <h2>Sem garantia</h2>
      <p>
        O ViStream é oferecido como está, sem garantia de que vai funcionar sempre ou sem erros. Podemos mudar ou encerrar o
        serviço; se as contas forem encerradas, avisamos antes para você poder baixar os seus dados.
      </p>

      <h2>Encerramento</h2>
      <p>Contas que descumprirem estes Termos podem ser suspensas ou excluídas.</p>

      <h2>Privacidade</h2>
      <p>
        O tratamento dos seus dados segue a <a href="#/privacidade">Política de privacidade</a>.
      </p>

      <h2>Lei e foro</h2>
      <p>
        Estes Termos seguem as leis do Brasil. Dúvidas: <Contact />.
      </p>
    </>
  )
}

function Body({ doc }: { doc: LegalDoc }) {
  return (
    <article className="legal-doc">
      <h1>{TITLES[doc]}</h1>
      <p className="legal-updated">Atualizada em {LEGAL_UPDATED}.</p>
      {doc === 'privacidade' ? <Privacy /> : <Terms />}
    </article>
  )
}

/** Página aberta pelo endereço (#/privacidade, #/termos): abre sem login. */
export default function LegalPage({ doc, back }: { doc: LegalDoc; back?: ReactNode }) {
  useEffect(() => {
    document.title = `${TITLES[doc]} · ViStream`
    window.scrollTo(0, 0)
  }, [doc])
  return (
    <div className="legal-page">
      {back}
      <Body doc={doc} />
    </div>
  )
}

/** O mesmo texto por cima da tela, sem perder o que já foi digitado. */
export function LegalSheet({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="legal-sheet" role="dialog" aria-modal="true" aria-label={TITLES[doc]}>
      <div className="legal-sheet-body">
        <button type="button" className="btn legal-sheet-close" onClick={onClose} autoFocus>
          Fechar
        </button>
        <Body doc={doc} />
      </div>
    </div>
  )
}

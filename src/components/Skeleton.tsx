// Telas-esqueleto: enquanto os dados não chegam, a página mostra a silhueta do que vai aparecer, no mesmo
// lugar e do mesmo tamanho. Assim nada pula quando o conteúdo entra, e a espera parece menor que um "Carregando…".
import type { ReactNode } from 'react'

/**
 * O aviso em texto continua na página, só fora da vista: é ele que o leitor de tela anuncia
 * (a silhueta é enfeite para os olhos e fica de fora, com aria-hidden).
 */
export function Loading({ text, className, children }: { text: string; className?: string; children: ReactNode }) {
  return (
    <div className={className} role="status">
      <span className="sr-only">{text}</span>
      {children}
    </div>
  )
}

/** Capas com título: usam as classes do cartão de verdade, então ocupam o lugar exato dele no PC, no celular e na TV. */
export function SkelCards({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div className="card skel-card" key={i} aria-hidden>
          <div className="card-cover skel" />
          <div className="skel skel-line" />
          <div className="skel skel-line skel-short" />
        </div>
      ))}
    </>
  )
}

/** Uma fileira do Início ainda por chegar: o título já aparece, as capas vêm em silhueta. */
export function SkelRow({ title, text }: { title: string; text: string }) {
  return (
    <section className="row">
      <div className="row-head">
        <h2 className="row-title">{title}</h2>
      </div>
      <Loading className="row-scroll" text={text}>
        <SkelCards count={8} />
      </Loading>
    </section>
  )
}

/** Linhas da lista de episódios. */
export function SkelEpisodes({ count = 6 }: { count?: number }) {
  return (
    <ol className="episode-list" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <li className="episode skel-episode" key={i}>
          <span className="skel skel-num" />
          <span className="skel skel-thumb" />
          <span className="skel skel-line" />
        </li>
      ))}
    </ol>
  )
}

/** O topo da página de um anime, filme ou série: capa e algumas linhas. */
export function SkelDetail() {
  return (
    <div className="skel-detail" aria-hidden>
      <div className="skel skel-cover" />
      <div className="skel-detail-text">
        <div className="skel skel-title" />
        <div className="skel skel-line" />
        <div className="skel skel-line" />
        <div className="skel skel-line skel-short" />
      </div>
    </div>
  )
}

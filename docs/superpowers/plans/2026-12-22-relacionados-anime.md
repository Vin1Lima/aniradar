# Continuações e recomendações de anime: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Goal:** a página do anime mostra as outras temporadas, histórias ligadas e animes parecidos. Quem termina uma temporada vai para a seguinte com um clique.

**Architecture:** uma consulta nova no AniList, separada da que abre a página, para um erro nela não atrapalhar. O resultado vira duas fileiras e um botão.

**Tech Stack:** React 19, TypeScript, AniList GraphQL, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 5)

## Base técnica conferida

Consulta testada com o anime 154587 (Frieren), sem login:
```graphql
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    relations {
      edges {
        relationType(version: 2)
        node { id type format isAdult seasonYear title { romaji english native } coverImage { large } }
      }
    }
    recommendations(sort: RATING_DESC, perPage: 12) {
      nodes { rating mediaRecommendation { id type isAdult title { romaji english native } coverImage { large } } }
    }
  }
}
```
A resposta mistura mangás (`type: MANGA`) e clipes (`format: MUSIC`): precisa filtrar. `mediaRecommendation` pode vir vazio na API, então o código trata `null`. O AniList respondeu com limite de 30 pedidos por minuto. Documentação: https://anilist.gitbook.io/anilist-apiv2-docs/

O texto dos termos de uso do AniList não abriu para mim (erro 403). O app já usa a API; esta consulta não muda o tipo de uso.

## O que a pessoa vê

- Fileira "Temporadas e histórias ligadas", depois dos episódios. Cada cartão diz o que é: "Continuação · 2026", "Temporada anterior", "História paralela", "Outra versão", "Resumo".
- Fileira "Quem gostou deste também gostou", com até 12 animes.
- Terminou o último episódio que saiu e existe continuação: no lugar do botão de assistir, "Ir para a continuação: Nome".
- Sem dados ou com erro, as fileiras não aparecem. A página não mostra erro por isso.

## Global Constraints

- Conteúdo adulto fica de fora (`isAdult`), como no resto do app.
- A consulta só parte depois que a página do anime carregou.
- Ramo próprio. Push só com OK.

## Review Focus

1. **Continuação que ainda não estreou:** o cartão aparece com o ano; o botão também leva à página, que mostra a contagem.
2. **Duas continuações** (temporada e filme): o botão usa a mais antiga pelo ano; sem ano, a primeira da resposta (Task 1).
3. **Erro ou demora do AniList:** o resto da página não muda (Task 2).

---

### Task 1: A consulta

**Files:** Modify `src/api/anilist.ts`; Create `src/lib/related.ts`, `src/lib/related.test.ts`

```ts
// src/api/anilist.ts
export interface RelatedNode {
  id: number
  type: string
  format: string | null
  isAdult: boolean
  seasonYear: number | null
  title: { romaji: string | null; english: string | null; native: string | null }
  coverImage: { large: string }
}
export interface RawRelated {
  relations: { edges: { relationType: string; node: RelatedNode | null }[] } | null
  recommendations: { nodes: { rating: number; mediaRecommendation: RelatedNode | null }[] } | null
}
export function getRelated(id: number): Promise<RawRelated>

// src/lib/related.ts
export interface RelatedCard { id: number; title: string; cover: string; label: string }
export interface Related { linked: RelatedCard[]; similar: RelatedCard[]; sequel: RelatedCard | null }
export function toRelated(raw: RawRelated): Related
```
Pedir em `recommendations` os mesmos campos de `node`, para servir o mesmo tipo.

Regras de `toRelated`:
- Só `type === 'ANIME'`, não adulto e `format !== 'MUSIC'`.
- Tipos aceitos, na ordem: `PREQUEL` "Temporada anterior", `SEQUEL` "Continuação", `PARENT` "História principal", `SIDE_STORY` "História paralela", `SPIN_OFF` "Derivado", `ALTERNATIVE` "Outra versão", `SUMMARY` "Resumo". Os outros saem.
- O ano entra no rótulo quando existe: "Continuação · 2026".
- `similar`: só `rating > 0`, sem repetir o que está em `linked`.
- `sequel`: a `SEQUEL` de menor `seasonYear`.

- [ ] Testes que falham primeiro:
  - `tira mangá, clipe e adulto`.
  - `ordena por tipo e põe o ano`.
  - `parecidos não repetem o que já está ligado`.
  - `recomendação vazia não quebra`: `mediaRecommendation: null` e `recommendations: null`.
  - `duas continuações: fica a mais antiga`.

### Task 2: As fileiras

**Files:** Create `src/components/Related.tsx` + teste; Modify `src/pages/AnimeDetail.tsx`

- Em `Detail`: `const related = useAsync(() => getRelated(media.id).then(toRelated), [media.id])`. Usar só `related.data`, e só com `!related.loading`: ao trocar de anime, `useAsync` mantém os dados do anterior até a resposta nova. Teste: `ao trocar de anime, não mostra as fileiras do anterior`.
- `<Related data={related.data} />` depois do `EpisodeList`, com `Row` e `AnimeCard` (`id`, `title`, `cover`, `subtitle={label}`).
- Conferir a largura de `Row` dentro de `.detail-info`; se cortar, pôr as fileiras fora de `.detail`, ainda dentro de `.page`.

- [ ] Testes que falham primeiro:
  - `mostra as duas fileiras`.
  - `sem dados não mostra nada`: nenhum título de seção.
  - `erro na consulta não muda a página`: a sinopse e os episódios aparecem, e não há `role="alert"`.

### Task 3: O botão da continuação

**Files:** Modify `src/components/EpisodeList.tsx` + teste, `src/pages/AnimeDetail.tsx`

- `Props` ganha `sequel?: { id: number; title: string } | null`, vindo de `related.data?.sequel`, com o mesmo cuidado do `loading`.
- Mostrar quando `media.episodes != null`, a pessoa terminou o último (`isFinished(target(media.episodes).title)`, ou a lista está em `COMPLETED`), `upNext` é `null` e nada toca. Usar `Link` com `className="btn btn-primary btn-big"` e o texto "Ir para a continuação: {title}".
- Fica no mesmo `div.episode-continue`.

- [ ] Testes que falham primeiro:
  - `terminou a temporada: oferece a continuação`, com link `/anime/2`.
  - `ainda faltam episódios: não oferece`.
  - `sem continuação: nada muda`.

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build`.
- [ ] **Site e PC:** Frieren (154587), um filme de anime e um anime sem continuação; largura de 390 e 1280 px.
- [ ] **Android:** as fileiras rolam com o dedo sem rolar a página para o lado.

## Fica de fora

- Filmes e séries: o Cinemeta não oferece "parecidos". Outra fonte pediria chave de API.
- "Porque você viu X" na tela inicial.
- Oferecer a continuação dentro do player no fim da temporada.

# Busca única: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Goal:** um campo que procura animes, filmes e séries ao mesmo tempo, e o que já está na lista da pessoa.

**Architecture:** uma página nova em `/buscar` chama as três buscas que já existem. Cada parte tem o próprio carregamento e o próprio erro, então uma fonte fora do ar não esconde as outras.

**Tech Stack:** React 19, React Router 7, TypeScript, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 4)

## Base técnica conferida

- `browseAnime({ search }, 1)` em `src/api/anilist.ts` e `getCatalog('movie' | 'series', { search })` em `src/api/cinemeta.ts` já funcionam sem chave.
- A busca do Cinemeta por "duna" devolveu 20 filmes e 20 séries, com "Dune" entre eles: título em português funciona ao menos nesse caso.
- O AniList respondeu com limite de 30 pedidos por minuto. `anilistQuery` já guarda cada resposta por 5 minutos.
- Hoje `/buscar` leva a `/catalogo` (`src/App.tsx`), com um teste em `Catalog.test.tsx` (`/buscar leva ao catálogo`), que muda neste plano.

## O que a pessoa vê

- "Buscar" no menu, logo depois de "Início". No PC e no site, a tecla `/` abre a busca com o cursor no campo.
- Um campo: "Anime, filme ou série…". Os resultados aparecem enquanto digita, a partir de 2 letras.
- Quatro partes, nesta ordem, cada uma só se tiver resultado: "Na sua lista", "Animes", "Filmes", "Séries".
- Até 12 de cada. "Ver todos" leva ao catálogo daquele tipo com a mesma busca.
- Uma fonte fora do ar: "Não consegui procurar filmes agora." e "Tentar de novo", só naquela parte.
- Nada em lugar nenhum: "Nada encontrado para "xyz". Confira o nome ou tente em inglês."
- Voltar de um título mantém a busca, porque ela fica no endereço (`?q=`).

## Global Constraints

- O que a pessoa procura não é guardado nem vai para a conta.
- Um pedido por pausa na digitação (400 ms, como hoje).
- As buscas de cada catálogo continuam onde estão.
- Ramo próprio. Push só com OK.

## Review Focus

1. **Resposta velha chegando depois da nova** (Task 2, `resposta atrasada não troca o resultado`).
2. **Uma fonte falha** (Task 2).
3. **A tecla `/` num campo de texto** escreve a barra (Task 3).
4. **Menu no celular:** 8 itens. A barra já rola para o lado (`overflow-x: auto`, itens de 64 px); conferir em 360 px.

---

### Task 1: Peças comuns

**Files:** Create `src/lib/useDebounced.ts`, `src/lib/findInList.ts` + `src/lib/findInList.test.ts`; Modify `src/pages/Catalog.tsx`, `src/pages/Titles.tsx`

- Mover `useDebounced`, igual e repetida nas duas páginas, para `src/lib/useDebounced.ts`.
- `findInList(list: AnimeList, query: string): ListEntry[]`: usa `norm` de `src/lib/match.ts`; aceita trecho do título em qualquer posição; quem começa com a busca vem antes; o resto por `updatedAt`; no máximo 12.

- [ ] Testes que falham primeiro:
  - `acha sem acento e sem maiúscula`: "acao" acha "Ação Total".
  - `quem começa com a busca vem primeiro`.
  - `busca vazia não acha nada`.
- `norm` tira acentos e pontuação, mas põe um espaço em cada ponta: usar `norm(x).trim()` dos dois lados, senão "fri" não acha "Frieren". Título só em japonês vira vazio; nesse caso comparar com `toLowerCase().includes`. Teste: `acha pelo começo da palavra`.
- [ ] `Catalog.test.tsx` e `Titles.test.tsx` continuam verdes.

### Task 2: A página (`src/pages/Search.tsx`)

**Files:** Create `src/pages/Search.tsx`, `src/pages/Search.test.tsx`; Modify `src/App.tsx`, `src/pages/Catalog.test.tsx`, `src/styles.css`

```tsx
interface Hit { key: string; to: string; title: string; cover: string; subtitle?: string }
function Section({ title, more, failed, search, query }: {
  title: string
  more: string
  /** "filmes", para a mensagem de erro */
  failed: string
  search: (q: string) => Promise<Hit[]>
  query: string
})
```
- `Section` usa `useAsync(() => search(query), [query])`. `useAsync` já descarta a resposta antiga, mas mostra os dados anteriores enquanto carrega: com `loading`, deixar a parte esmaecida.
- Carregando: "Procurando animes…". Com itens: `<h2>`, "Ver todos" e `.grid` com `AnimeCard`.
- Legendas dos cartões: as mesmas do `Catalog` (ano, formato, nota) e do `Titles` (ano, nota). Exportar `FORMAT_LABEL` de `Catalog.tsx` ou mover para `src/api/anilist.ts`.
- `Ver todos`: `/catalogo?q=…`, `/filmes?q=…`, `/series?q=…`, com `encodeURIComponent`. As três páginas já leem `q`.
- A mensagem "Nada encontrado" precisa saber o resultado das três: cada `Section` avisa a página por `onResult(count: number | 'erro' | null)`. A mensagem só aparece quando as três responderam 0 e a lista também.
- O campo tem `type="search"`, `aria-label="Buscar anime, filme ou série"` e `autoFocus`.
- Em `App.tsx`, `/buscar` passa a mostrar `<Search />`, e `Navigate` sai do import se não for mais usado.

- [ ] Testes que falham primeiro (`Search.test.tsx`, com `vi.mock` das duas APIs):
  - `procura nos três e mostra cada parte`.
  - `com uma letra não procura`: nenhuma API chamada.
  - `uma fonte fora do ar não esconde as outras`, e "Tentar de novo" pede só aquela.
  - `nada encontrado aparece uma vez, depois das três respostas`.
  - `resposta atrasada não troca o resultado`.
  - `o que está na lista aparece primeiro, sem internet`.
  - `Ver todos leva a busca junto`: link `/filmes?q=duna%20parte%202`.
  - `a busca do endereço preenche o campo`.
- [ ] Trocar o teste `/buscar leva ao catálogo` por `/buscar abre a busca`.

### Task 3: Menu e tecla

**Files:** Modify `src/components/Nav.tsx`, `src/App.tsx`; Create `src/lib/useSlash.ts` + teste

- `LINKS` ganha `{ to: '/buscar', label: 'Buscar', icon: 'search' }` na segunda posição. Ícone: `M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20`.
- `useSlash(go: () => void)`: ouve `keydown`; ignora com Ctrl, Alt ou Meta, e quando o alvo é `input`, `textarea`, `select` ou editável. Usado no `Shell` com `navigate('/buscar')`. Em `/buscar`, o campo recebe o foco.

- [ ] Testes: `a tecla / abre a busca`; `escrevendo num campo, / é só uma barra`; `Ctrl+/ não faz nada`.
- [ ] `App.test.tsx`, `Home.test.tsx` e `Login.test.tsx` procuram links por nome: rodar tudo e ajustar só o que contar os itens do menu.

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build`.
- [ ] **Site:** 360, 768 e 1280 px; "frieren", "duna", "breaking bad", "xyzxyz"; com a rede cortada para uma das fontes.
- [ ] **PC:** `/` abre a busca; voltar mantém o resultado.
- [ ] **Android:** o teclado abre, o menu de baixo rola e os resultados não ficam atrás dele.
- [ ] README: acrescentar a busca e a tecla `/`.

## Fica de fora

- Buscas recentes e sugestões enquanto digita.
- Juntar o anime que aparece nas duas fontes: não há número em comum entre AniList e Cinemeta no app.
- Procurar por ator, diretor ou estúdio.
- Filtros na busca única: ficam nos catálogos.

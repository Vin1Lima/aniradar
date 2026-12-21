# Catálogo, episódios do MAL e feed automático — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Catálogo completo navegável (AniList), episódios e nota do MAL (Jikan) na página do anime e feed padrão que abre sozinho na página Torrents.

**Architecture:** `browseAnime` pagina o AniList com filtros. Novo cliente `jikan.ts` com fila, tempo limite e cache, usado só pela página do anime. Se o Jikan falhar, a página segue com os dados do AniList. Feed padrão salvo em `localStorage`.

**Tech Stack:** React 19, React Router 7 (`useSearchParams`), Vite, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-21-catalogo-episodios-design.md`

## Global Constraints

- Jikan: base `https://api.jikan.moe/v4`; fila com ≥ 400 ms entre pedidos; tempo limite 8 s; cache em memória 10 min; 429, rede e não-2xx viram `JikanError`.
- AniList: 30 por página; `isAdult: false`; cache atual de 5 min.
- Nenhuma fonte de torrent embutida. Nenhuma operação git. Interface em português.
- Imports de vitest explícitos (`import { describe, expect, it, vi } from 'vitest'`).

## Review Focus

1. Jikan fora do ar: a página do anime aparece inteira e a seção Episódios mostra o fallback com "Tentar de novo". → Task 3.
2. Anime sem `idMal`: nenhum pedido ao Jikan; aparecem só os dados do AniList. → Task 3.
3. Mudar um filtro depois de "Carregar mais" volta para a página 1, sem misturar resultados. → Task 2.
4. Resposta atrasada de um filtro antigo não sobrescreve a do filtro novo. → Task 2.
5. Feed padrão que falha ao carregar mostra o erro e não fica tentando em laço. → Task 4.

---

### Task 1: `jikan.ts` e `browseAnime`

**Files:** Create `src/api/jikan.ts`, `src/api/jikan.test.ts`. Modify `src/api/anilist.ts`, `src/api/types.ts` (`idMal: number | null`), `src/test/fixtures.ts` (`idMal: 52991`), `src/api/anilist.test.ts`.

**Produces:**

```ts
// jikan.ts
export class JikanError extends Error {}
export interface MalAnime { malId: number; url: string; score: number | null; scoredBy: number | null; rank: number | null; members: number | null }
export interface MalEpisode { number: number; title: string; titleRomaji: string | null; aired: string | null; filler: boolean; recap: boolean }
export interface MalEpisodePage { episodes: MalEpisode[]; hasNextPage: boolean }
export function getMalAnime(idMal: number): Promise<MalAnime>
export function getMalEpisodes(idMal: number, page: number): Promise<MalEpisodePage>
export function clearJikanCache(): void
export const malUrl = (idMal: number) => `https://myanimelist.net/anime/${idMal}`

// anilist.ts
export type SortKey = 'POPULARITY_DESC' | 'SCORE_DESC' | 'START_DATE_DESC' | 'TITLE_ROMAJI'
export interface BrowseFilters { search?: string; genre?: string; year?: number; format?: string; status?: string; sort?: SortKey }
export interface BrowsePage { media: Media[]; hasNextPage: boolean; total: number }
export function browseAnime(filters: BrowseFilters, page: number): Promise<BrowsePage>
export const FORMATS: { value: string; label: string }[]   // TV, MOVIE, OVA, ONA, SPECIAL, TV_SHORT
export const STATUSES: { value: string; label: string }[]  // RELEASING, FINISHED, NOT_YET_RELEASED
export const SORTS: { value: SortKey; label: string }[]
```

Mapeamento Jikan → tipos: `mal_id`, `url`, `score`, `scored_by`, `rank`, `members`; episódio `mal_id`→`number`, `title`, `title_romanji`→`titleRomaji`, `aired` (ISO ou null), `filler`, `recap`; `pagination.has_next_page`. Com busca de texto e sem ordem escolhida, a ordem vira `SEARCH_MATCH`. `searchAnime` é removida, porque o Catálogo substitui a página Buscar.

- [ ] Testes: fila espaça pedidos (dois pedidos → segundo `fetch` só após 400 ms, com relógio falso); cache devolve a mesma promessa; 429 e rede rejeitam com `JikanError` e não ficam no cache; mapeamento de campos; `browseAnime` manda `page`, `format`, `status`, `sort` e devolve `hasNextPage`/`total`; busca sem ordem usa `SEARCH_MATCH`.
- [ ] Rodar → falha; implementar; rodar → passa.

### Task 2: página Catálogo

**Files:** Create `src/pages/Catalog.tsx`, `src/pages/Catalog.test.tsx`. Delete `src/pages/Search.tsx`. Modify `src/App.tsx` (`/catalogo`; `/buscar` → `<Navigate to="/catalogo" replace />`), `src/components/Nav.tsx` (`Catálogo`, `⌕`).

Filtros na URL via `useSearchParams` (`q`, `genero`, `ano`, `formato`, `situacao`, `ordem`); busca com espera de 400 ms. Estado local: `pages: Media[][]`, `page`, `hasNextPage`, `total`. Troca de filtro zera a lista. Respostas de filtros antigos são ignoradas (contador de pedido). "Carregar mais" pede `page + 1` e acrescenta, sem repetir ids. Mostra "N animes" (formatado pt-BR). Cards: subtítulo `ano · formato · ★ nota%`.

- [ ] Testes (mock de `browseAnime`): mostra resultados e total; "Carregar mais" acrescenta a página 2 e some quando `hasNextPage` é false; mudar o gênero volta à página 1 e grava `genero` na URL; abrir `/catalogo?q=frieren` preenche a busca; resposta antiga atrasada não aparece; `/buscar` redireciona; erro mostra `ErrorBox`.
- [ ] Rodar → falha; implementar; rodar → passa.

### Task 3: nota do MAL e seção Episódios

**Files:** Create `src/components/EpisodeList.tsx`, `src/components/EpisodeList.test.tsx`, `src/components/MalScore.tsx`. Modify `src/pages/AnimeDetail.tsx`, `src/styles.css`.

- `MalScore({ idMal })`: link "Ver no MyAnimeList ↗" sempre que houver `idMal`; ao lado, se o Jikan responder, "MAL ★ 9,1 · #1 · 3,2 mi membros". Se falhar, não mostra nada além do link.
- `EpisodeList({ idMal, episodes, nextAiring })`: carrega a página 1; lista número, título, romaji, data (`toLocaleDateString('pt-BR')`) e etiquetas Filler/Recap; "Carregar mais" enquanto `hasNextPage`. Erro → "A lista de episódios vem do MyAnimeList, que não respondeu agora." + total e próximo episódio do AniList + "Tentar de novo". Sem `idMal` → só total e próximo episódio. Lista vazia → "O MyAnimeList ainda não tem a lista de episódios deste anime."

- [ ] Testes: lista e etiquetas; carregar mais; erro mostra fallback, e "Tentar de novo" chama de novo e mostra a lista; sem `idMal` não chama o Jikan; `MalScore` com falha mostra só o link.
- [ ] Rodar → falha; implementar; rodar → passa.

### Task 4: feed automático

**Files:** Modify `src/lib/feeds.ts`, `src/lib/feeds.test.ts`, `src/pages/Torrents.tsx`, `src/pages/Torrents.test.tsx`.

```ts
export const DEFAULT_FEED_KEY = 'aniradar:feeds:default:v1'
export function getDefaultFeed(storage: Storage): string | null
export function setDefaultFeed(storage: Storage, url: string | null): void
```

Ao montar, se houver feed padrão, a página o carrega uma vez. Uma falha mostra o erro, sem nova tentativa automática. Com feed aberto por URL: "★ Abrir sempre este feed" / "Não abrir mais sozinho". Marcar como padrão também salva o feed. O chip do feed padrão mostra ★. Remover o chip do feed padrão limpa o padrão.

- [ ] Testes: get/set/limpar; ao abrir com padrão salvo chama `fetchFeedText` uma vez e lista; botão alterna; falha mostra erro e não repete.
- [ ] Rodar → falha; implementar; rodar → passa.

### Task 5: verificação

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build` sem erros.
- [ ] No navegador: Catálogo com filtros, Carregar mais, voltar do anime mantendo a busca; página do anime com o fallback do Jikan (que não responde nesta rede); Torrents abrindo o feed padrão (servido localmente).

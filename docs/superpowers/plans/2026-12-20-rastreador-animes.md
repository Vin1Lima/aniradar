# AniRadar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um rastreador de animes em PWA (React) que mostra temporada atual, próximos episódios, onde assistir legalmente e a lista pessoal do usuário salva no navegador.

**Architecture:** SPA estática (Vite) com HashRouter. Dados de anime vêm da API GraphQL pública do AniList por um cliente fino com cache em memória. A lista do usuário é um módulo puro (`lib/list.ts`) persistido em `localStorage` e exposto por um hook React.

**Tech Stack:** React 19, TypeScript, Vite, React Router 7, Vitest + jsdom + Testing Library, vite-plugin-pwa.

**Spec:** `docs/superpowers/specs/2026-12-20-rastreador-animes-design.md`

## Global Constraints

- **Nenhuma operação git** (sem `git init`, add ou commit). O usuário publica a pasta no próprio repositório. Os passos de "commit" deste plano são substituídos por "rodar todos os testes".
- Toda a interface em português do Brasil.
- Tema escuro: fundo `#0f0f12`, superfície `#1b1b21`, texto `#f2f2f2`, destaque laranja `#ff6a1a`. Não usar nome nem logo de terceiros.
- API: `POST https://graphql.anilist.co`, sem chave. Limite de ~30 req/min.
- Lista salva em `localStorage` na chave `aniradar:list:v1`.
- Sem anúncios, analytics nem backend.
- Nome do app: "AniRadar".

## Review Focus

1. `localStorage` vazio, corrompido ou com JSON inválido: a lista vem vazia e o app não quebra. (Task 2)
2. AniList responde 429, 5xx ou está offline: mensagem amigável com botão "Tentar de novo", sem tela branca. (Tasks 3 e 4)
3. Anime em exibição com `episodes: null`: o +1 funciona sem limite e mostra "Ep 7 de ?". (Task 2)
4. Descrição com HTML (`<br>`, `<i>`): mostrada como texto limpo, nunca via `dangerouslySetInnerHTML`. (Task 1)
5. Anime sem links de streaming ou sem título em inglês: mostra "Nenhum link oficial conhecido" e usa o título romaji. (Tasks 1 e 5)

---

### Task 1: Projeto base e utilitários puros

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.gitignore`, `src/main.tsx`, `src/App.tsx` (placeholder), `src/test/setup.ts`
- Create: `src/lib/season.ts`, `src/lib/time.ts`, `src/lib/text.ts`
- Test: `src/lib/season.test.ts`, `src/lib/time.test.ts`, `src/lib/text.test.ts`

**Interfaces:**
- Produces:
  - `type Season = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL'`
  - `currentSeason(date: Date): { season: Season; year: number }`: Jan–Mar WINTER, Abr–Jun SPRING, Jul–Set SUMMER, Out–Dez FALL.
  - `seasonLabel(season: Season, year: number): string`: `"Outono 2026"` (Inverno/Primavera/Verão/Outono).
  - `formatCountdown(seconds: number): string`: `"2d 4h"`, `"3h 12m"`, `"12m"`, `"agora"` quando `<= 0`.
  - `cleanDescription(text: string | null): string`: `<br>` vira quebra de linha, remove as outras tags, decodifica `&amp; &quot; &#039; &lt; &gt;`, faz trim. Retorna `"Sem sinopse."` para null ou vazio.
  - `displayTitle(t: { english: string | null; romaji: string | null; native?: string | null }): string`: english, senão romaji, senão native, senão `"Sem título"`.

- [ ] **Step 1: Scaffold.** `npm create vite@latest . -- --template react-ts` (pasta já tem `docs/`, aceite manter os arquivos). Depois `npm i react-router-dom` e `npm i -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event vite-plugin-pwa`. Configure `test: { environment: 'jsdom', setupFiles: './src/test/setup.ts' }` no `vite.config.ts`, `base: './'`, script `"test": "vitest run"`. Remova os assets de demonstração do Vite e verifique se o `.gitignore` contém `node_modules` e `dist`.
- [ ] **Step 2: Write failing tests**
```ts
expect(currentSeason(new Date('2026-12-20'))).toEqual({ season: 'FALL', year: 2026 })
expect(currentSeason(new Date('2027-01-05'))).toEqual({ season: 'WINTER', year: 2027 })
expect(currentSeason(new Date('2026-07-01'))).toEqual({ season: 'SUMMER', year: 2026 })
expect(seasonLabel('FALL', 2026)).toBe('Outono 2026')
expect(formatCountdown(2*86400 + 4*3600 + 59)).toBe('2d 4h')
expect(formatCountdown(3*3600 + 12*60)).toBe('3h 12m')
expect(formatCountdown(12*60 + 5)).toBe('12m')
expect(formatCountdown(0)).toBe('agora')
expect(cleanDescription('A<br><br>B <i>c</i> &amp; d')).toBe('A\n\nB c & d')
expect(cleanDescription(null)).toBe('Sem sinopse.')
expect(displayTitle({ english: null, romaji: 'Sousou no Frieren' })).toBe('Sousou no Frieren')
expect(displayTitle({ english: null, romaji: null })).toBe('Sem título')
```
- [ ] **Step 3: Run** `npx vitest run src/lib` → FAIL (módulos inexistentes).
- [ ] **Step 4: Implement** as funções acima.
- [ ] **Step 5: Run** `npx vitest run src/lib` → PASS. `npm run build` → sucesso.

### Task 2: Lista do usuário

**Files:**
- Create: `src/lib/list.ts`, `src/lib/useList.ts`
- Test: `src/lib/list.test.ts`

**Interfaces:**
- Produces:
  - `type Status = 'WATCHING' | 'PLANNING' | 'COMPLETED' | 'PAUSED' | 'DROPPED'`
  - `STATUS_LABEL: Record<Status, string>`: Assistindo, Planejo assistir, Completo, Pausado, Larguei.
  - `interface ListEntry { id: number; title: string; cover: string; status: Status; progress: number; score: number | null; totalEpisodes: number | null; updatedAt: number }`
  - `type AnimeList = Record<number, ListEntry>`
  - `loadList(storage: Storage): AnimeList`: retorna `{}` se a chave não existe, se o JSON é inválido ou se não é um objeto.
  - `saveList(storage: Storage, list: AnimeList): void`
  - `upsertEntry(list, entry: Omit<ListEntry,'updatedAt'> , now = Date.now()): AnimeList`: imutável.
  - `incrementProgress(list, id, now = Date.now()): AnimeList`: +1. Se chega a `totalEpisodes` (não nulo), status vira COMPLETED. Nunca passa do total. Se `totalEpisodes` é null, sobe sem limite. Se o status era PLANNING, vira WATCHING.
  - `removeEntry(list, id): AnimeList`
  - `progressLabel(e: ListEntry): string`: `"Ep 7 de 12"` / `"Ep 7 de ?"`.
  - `useList(): { list: AnimeList; upsert(e): void; increment(id): void; remove(id): void }`: lê e grava `localStorage['aniradar:list:v1']` e sincroniza entre componentes (useSyncExternalStore com listeners e evento `storage`).

- [ ] **Step 1: Write failing tests:** `loadList` com chave ausente, `'{oops'` e `'[1,2]'` → `{}`; ida e volta save/load; `incrementProgress` de 11/12 → 12 e COMPLETED; de 12/12 continua 12; `totalEpisodes:null` 7 → 8 e status mantido; PLANNING 0 → WATCHING 1; `progressLabel` para os dois casos; `removeEntry` remove.
- [ ] **Step 2: Run** `npx vitest run src/lib/list.test.ts` → FAIL.
- [ ] **Step 3: Implement** `list.ts` e `useList.ts`.
- [ ] **Step 4: Run** → PASS.

### Task 3: Cliente AniList

**Files:**
- Create: `src/api/types.ts`, `src/api/anilist.ts`
- Test: `src/api/anilist.test.ts` (fetch mockado com `vi.stubGlobal`)

**Interfaces:**
- Produces:
  - `interface Media { id; title: { romaji: string|null; english: string|null; native: string|null }; coverImage: { extraLarge: string; large: string; color: string|null }; bannerImage: string|null; description: string|null; genres: string[]; averageScore: number|null; episodes: number|null; status: string; format: string|null; season: Season|null; seasonYear: number|null; studios: { nodes: { name: string }[] }; nextAiringEpisode: { episode: number; airingAt: number; timeUntilAiring: number } | null; externalLinks: { site: string; url: string; type: string; language: string|null; icon: string|null; color: string|null }[] }`
  - `interface Airing { episode: number; airingAt: number; media: Media }`
  - `class AniListError extends Error { kind: 'rate-limit' | 'network' | 'server' }`
  - `anilistQuery<T>(query: string, variables: object): Promise<T>`: POST JSON. Cache em `Map` por `query+JSON(variables)` durante 5 min. Erros: 429 → `rate-limit`; fetch rejeitado → `network`; outros status não-ok ou `errors` na resposta → `server`.
  - `getSeasonAnime(season, year, page = 1): Promise<Media[]>`: `Page(perPage: 30) media(season, seasonYear, type: ANIME, sort: POPULARITY_DESC, isAdult: false)`.
  - `getAnime(id: number): Promise<Media>`
  - `searchAnime(opts: { search?: string; genre?: string; year?: number }): Promise<Media[]>`: perPage 30, type ANIME, isAdult false, `sort: SEARCH_MATCH` se há busca, senão `POPULARITY_DESC`. Variáveis vazias são omitidas.
  - `getAiringSchedule(mediaIds: number[], from: number, to: number): Promise<Airing[]>`: `Page(perPage: 50) airingSchedules(mediaId_in, airingAt_greater: from, airingAt_lesser: to, sort: TIME)`. Com `mediaIds` vazio, retorna `[]` sem chamar a rede.
  - `GENRES: string[]`: lista fixa de gêneros do AniList (Action, Adventure, Comedy, Drama, Fantasy, Horror, Mahou Shoujo, Mecha, Music, Mystery, Psychological, Romance, Sci-Fi, Slice of Life, Sports, Supernatural, Thriller).
  - Um fragmento GraphQL `MEDIA_FIELDS` compartilhado com todos os campos de `Media` (`description(asHtml: false)`, `studios(isMain: true)`).
- Os links de streaming (`type === 'STREAMING'`) são filtrados na UI.

- [ ] **Step 1: Write failing tests:** duas chamadas iguais a `getAnime(1)` fazem só 1 fetch; resposta 429 rejeita com `kind === 'rate-limit'`; fetch rejeitado → `'network'`; body `{errors:[...]}` → `'server'`; `getAiringSchedule([], 0, 1)` → `[]` com 0 fetches; `searchAnime({search:'frieren'})` envia `variables.search === 'frieren'` e não envia `genre`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

### Task 4: Layout, componentes e Início

**Files:**
- Create: `src/styles.css`, `src/components/Nav.tsx`, `src/components/AnimeCard.tsx`, `src/components/Row.tsx`, `src/components/Countdown.tsx`, `src/components/ErrorBox.tsx`, `src/lib/useAsync.ts`, `src/pages/Home.tsx`
- Modify: `src/App.tsx` (HashRouter com rotas `/`, `/anime/:id`, `/lista`, `/buscar`, `/calendario`)
- Test: `src/components/ErrorBox.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: Error | undefined; loading: boolean; retry(): void }`
  - `<ErrorBox error={Error} onRetry={() => void} />`: texto por tipo: rate-limit "Muitas consultas ao AniList. Espere um minuto e tente de novo.", network "Sem conexão com a internet.", outro "Algo deu errado ao carregar.". Botão "Tentar de novo".
  - `<AnimeCard media={Media} subtitle?: string />`: capa 2:3, título com `displayTitle` e link para `/anime/:id`.
  - `<Row title: string; children />`: fileira com rolagem horizontal.
  - `<Countdown airingAt={number} />`: `formatCountdown(airingAt - agora)`, atualizado a cada 60 s.
- Home: banner com o 1º anime da temporada (bannerImage, título, botão "Ver detalhes"). Fileiras: **Continuar assistindo** (entradas WATCHING ordenadas por `updatedAt` desc, cartão com `progressLabel` e botão **+1**, que chama `increment`; fileira escondida se vazia), **Sai esta semana** (`getAiringSchedule` dos ids da lista de agora a +7 dias, subtítulo `Ep N · <Countdown>`; se a lista estiver vazia, mostra uma dica para adicionar animes), **Temporada atual · {seasonLabel}**.
- Nav fixa no topo com: AniRadar (logo em texto), Início, Minha lista, Calendário, Buscar. No celular (`max-width: 640px`) vira barra inferior.

- [ ] **Step 1: Write failing test:** ErrorBox com `new AniListError('x','rate-limit')` mostra o texto de rate-limit, e clicar em "Tentar de novo" chama `onRetry`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** os componentes, o Home e as rotas (as páginas ainda não feitas podem ser placeholders). **Step 4: Run** `npm test` → PASS. `npm run build` → sucesso.

### Task 5: Página do anime

**Files:**
- Create: `src/pages/AnimeDetail.tsx`, `src/components/StatusControls.tsx`
- Test: `src/components/StatusControls.test.tsx`

**Interfaces:**
- Consumes: `getAnime`, `useList`, `cleanDescription`, `displayTitle`, `STATUS_LABEL`.
- Produces: `<StatusControls media={Media} />`: sem entrada, mostra o botão "+ Adicionar à lista" (cria a entrada como PLANNING, progresso 0). Com entrada: select de status, `−`/`+` de episódio (mín. 0, máx. `episodes` se conhecido), select de nota 1–10 ou "–", botão "Remover".
- Página: banner (ou cor da capa se não há banner), capa, título e título nativo, chips de gêneros, nota `averageScore%`, estúdio, formato, episódios ("? episódios" se null), "Próximo: Ep N em <Countdown>" se `nextAiringEpisode`, sinopse limpa em `white-space: pre-line`, **Onde assistir** com botões dos `externalLinks` de `type === 'STREAMING'` (`target="_blank" rel="noopener noreferrer"`, cor do link como borda). Sem links: "Nenhum link oficial conhecido."

- [ ] **Step 1: Write failing tests:** StatusControls sem entrada mostra "Adicionar à lista", e clicar cria a entrada PLANNING; com entrada 12/12 o botão `+` fica desabilitado. Use `localStorage.clear()` no `beforeEach`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` → PASS.

### Task 6: Minha lista e Busca

**Files:**
- Create: `src/pages/MyList.tsx`, `src/pages/Search.tsx`

**Interfaces:**
- Consumes: `useList`, `searchAnime`, `GENRES`, `AnimeCard`, `ErrorBox`, `useAsync`.
- MyList: abas por status com contagem ("Assistindo (3)"). Grade de cartões com `progressLabel` e +1 nas abas Assistindo e Pausado. Aba vazia: "Nada aqui ainda."
- Search: campo de texto com debounce de 400 ms, select de gênero (`GENRES`, "Todos") e campo de ano (number). Sem nenhum filtro, mostra os populares. Resultado vazio: "Nenhum anime encontrado."

- [ ] **Step 1: Implement** as duas páginas.
- [ ] **Step 2: Run** `npm test` e `npm run build` → PASS / sucesso.

### Task 7: Calendário, PWA e README

**Files:**
- Create: `src/lib/schedule.ts`, `src/pages/Calendar.tsx`, `public/icon.svg`, `README.md`
- Modify: `vite.config.ts` (VitePWA)
- Test: `src/lib/schedule.test.ts`

**Interfaces:**
- Produces: `groupByDay(airings: Airing[], now: Date): { date: Date; label: string; items: Airing[] }[]`: 7 dias a partir de hoje (fuso local), rótulos "Hoje", "Amanhã" e depois o dia da semana em pt-BR (`toLocaleDateString('pt-BR', { weekday: 'long' })`, com a primeira letra maiúscula). Dias sem episódios aparecem com `items: []`.
- Calendar: `getAiringSchedule` dos ids da lista (status WATCHING ou PLANNING) para 7 dias. Cada dia mostra a hora (`HH:mm`), a capa pequena, o título e "Ep N". Lista vazia: dica para adicionar animes.
- PWA: `VitePWA({ registerType: 'autoUpdate', manifest: { name: 'AniRadar', short_name: 'AniRadar', theme_color: '#ff6a1a', background_color: '#0f0f12', display: 'standalone', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] } })`.
- README em português: o que é, `npm install`, `npm run dev`, `npm test`, `npm run build`, como publicar no GitHub Pages e o crédito de dados "Dados fornecidos por AniList".

- [ ] **Step 1: Write failing test:** com `now` = 2026-12-20 10:00 local, um airing hoje às 22:00 cai em "Hoje", outro em 2026-12-21 cai em "Amanhã", o resultado tem 7 dias e o 3º rótulo é "Terça-feira".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` e `npm run build` → PASS / sucesso.

### Task 8: Verificação no navegador

- [ ] Rodar `npm run dev` (em background) e abrir no navegador embutido.
- [ ] Conferir: o Início carrega a temporada; a página de um anime mostra "Onde assistir"; adicionar, +1 e mudar status refletem em Minha lista e Continuar assistindo; recarregar mantém a lista; a Busca por "frieren" acha resultados; o Calendário mostra a semana; a vista em 375 px usa a barra inferior. Sem erros no console.

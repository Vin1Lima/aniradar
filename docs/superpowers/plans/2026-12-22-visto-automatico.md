# Marcar visto sozinho: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Goal:** terminar um episódio no player atualiza a Minha lista, e a lista de episódios mostra o que já foi visto e o que parou no meio.

**Architecture:** o player já anota o fim do vídeo (`done` em `src/lib/resume.ts`). Uma função pura (`applySeen`, em `src/lib/seen.ts`) compara essas anotações com a lista e devolve a lista atualizada. Um hook montado no `Shell` roda essa função quando as posições mudam. As marcas nos episódios são só leitura.

**Tech Stack:** React 19, TypeScript, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 1)

**Não verificado:** nada foi rodado no aparelho. Tudo o que o plano usa foi lido no código da 0.7.1.

## O que a pessoa vê

- Terminou o episódio 5 de um anime que está na lista: a lista passa para "Ep 5 de 12", sem apertar +1.
- Terminou o último: o título vai para "Completo".
- Estava em "Planejo assistir" ou "Pausado": passa para "Assistindo".
- Estava em "Completo" ou "Larguei": nada muda (rever não mexe na lista).
- Título fora da lista: nada é adicionado.
- Filme na lista que terminou: vai para "Completo".
- Cada linha de episódio visto mostra "✓ Visto". Episódio parado no meio mostra uma barra fina com o quanto já foi.
- Quem começa pelo episódio 5 fica com 5 vistos, como nos outros serviços. Dá para corrigir no controle da lista, e a correção fica.

## Global Constraints

- Sem mudança no banco: `list`, `resume` e `watched` já sincronizam. O campo novo de `watched` é opcional.
- A hora gravada na lista é a do fim do vídeo, não a de agora. Assim dois aparelhos chegam ao mesmo resultado, e uma correção feita depois em outro aparelho vence em `mergeKind('list')`.
- Textos: "✓ Visto"; para o leitor de tela, "Parou em 12:30".
- Ramo próprio. Push só com OK do dono.

## Review Focus

1. **Correção manual:** baixar o progresso depois de terminar o episódio não pode ser desfeito (Task 2, `correção manual depois do fim fica`).
2. **Episódio que ainda não saiu:** depois de ver o último lançado, o botão não pode oferecer o seguinte (Task 4).
3. **Laço:** gravar a lista não pode disparar nova gravação (Task 3, `não grava duas vezes`).
4. **Android:** a posição é gravada pela própria página e hoje não dispara `storage` (Task 1).
5. **Filmes com o mesmo nome:** a posição é guardada pelo nome; com dois iguais na lista, nenhum é marcado (Task 2).

---

### Task 1: O que `resume.ts` precisa dizer

**Files:** Modify `src/lib/resume.ts`; Test `src/lib/resume.test.ts`

**Produces:**
```ts
/** Quando o vídeo terminou; undefined se não terminou (ou recomeçou). */
export function finishedAt(key: string, storage: Storage = localStorage): number | undefined
/** Fração já vista (0 a 1) do vídeo parado no meio; undefined sem posição ou sem duração. */
export function resumeFraction(key: string, storage: Storage = localStorage): number | undefined
```
E `write()` passa a avisar as telas abertas, como `save()` em `watched.ts` já faz, depois do `noteWrite`:
```ts
if (typeof window !== 'undefined') window.dispatchEvent(new StorageEvent('storage', { key: RESUME_KEY }))
```
Motivo: no PC quem grava é a janela do player, e o navegador avisa a outra janela. No Android, `androidBridge` chama `saveResume` na mesma página, e o navegador não avisa quem gravou.

- [ ] Testes que falham primeiro:
  - `diz quando o vídeo terminou`: `saveResume('a', 1430, 1440, localStorage, 5000)`; `finishedAt('a')` é `5000`; depois de `saveResume('a', 60, 1440, localStorage, 6000)`, é `undefined`.
  - `diz quanto já foi visto`: `saveResume('a', 720, 1440)` dá `0.5`; sem duração, `undefined`; terminado, `undefined`.
  - `gravar a posição avisa as telas abertas`: um ouvinte de `storage` recebe `RESUME_KEY` uma vez.
- [ ] Rodar `npx vitest run src/lib/resume.test.ts`, implementar, rodar de novo.

### Task 2: A regra (`src/lib/seen.ts`)

**Files:** Create `src/lib/seen.ts`, `src/lib/seen.test.ts`; Modify `src/lib/watched.ts`, `src/lib/useAutoPlay.ts`, `src/pages/TitlePage.tsx`

`Watched` ganha `ordinal?: number` ("lugar do episódio na contagem da lista: séries contam por todas as temporadas"). `recordWatched` ganha um último parâmetro `ordinal?: number` e grava o campo só quando existe. `PlayTarget` ganha `ordinal?: number`, e `watch()` em `useAutoPlay` chama:
```ts
if (showRef.current) recordWatched(showRef.current, target.key, target.title, localStorage, Date.now(), target.ordinal)
```
Em `TitlePage`, mover `inOrder` para antes de `episodeTarget` e preencher `ordinal` com `inOrder.indexOf(e) + 1`, omitindo quando for 0 (especiais). Anime não precisa: o número é `Number(episode)`.

**Produces:**
```ts
/** A lista depois dos vídeos que terminaram. A mesma referência se nada muda. */
export function applySeen(list: AnimeList, watched: WatchedMap, finishedAt: (key: string) => number | undefined): AnimeList
/** O episódio já foi visto: pela contagem da lista ou porque terminou no player. */
export function episodeSeen(entry: ListEntry | undefined, ordinal: number | undefined, finished: boolean): boolean
```
Regra de `applySeen`:
- Para cada `w` em `watched`: `n = w.kind ? w.ordinal : Number(w.episode)`, `e = list[String(w.id)]`, `at = finishedAt(w.resumeKey)`.
- Pula se faltar `e`, `at` ou `n` inteiro maior que 0; se `at <= e.updatedAt`; ou se o status é `COMPLETED` ou `DROPPED`.
- `progress = Math.max(e.progress, Math.min(n, e.totalEpisodes ?? Infinity))`. O status é `COMPLETED` se chegou ao total; senão `WATCHING`.
- Grava com `upsertEntry(list, {...}, at)`. Como `at > e.updatedAt`, `updatedAt` fica igual a `at`.
- Filmes (`e.kind === 'movie'`): usa `finishedAt(e.title)`, porque o alvo do filme usa `title.name` como chave e `ListControls` grava o mesmo nome. Pula se outro filme da lista tem o mesmo título. Vira `progress: 1`, `COMPLETED`.

- [ ] Testes que falham primeiro (`seen.test.ts`):
  - `terminar o episódio 5 leva a lista para 5`: progresso 4, `updatedAt` 1000, fim em 2000 → progresso 5, `WATCHING`, `updatedAt` 2000.
  - `o último episódio completa`: total 12, episódio 12 → `COMPLETED`.
  - `planejado e pausado passam para assistindo`.
  - `completo e largado não mudam`: devolve a mesma referência (`toBe(list)`).
  - `rever um episódio antigo não volta o progresso`: progresso 10, episódio 3 → 10.
  - `correção manual depois do fim fica`: fim em 2000, `updatedAt` 3000 → mesma referência.
  - `série usa a contagem por todas as temporadas`: `episode '2:5'`, `ordinal 15` → 15; sem `ordinal`, nada muda.
  - `filme terminado fica visto` e `dois filmes com o mesmo nome: nenhum muda`.
  - `fora da lista não entra`.
- [ ] Em `watched.test.ts`: `guarda a contagem do episódio da série`.
- [ ] Em `TitlePage.test.tsx`: tocar o T2E1 de uma série com 10 episódios na 1ª temporada grava `ordinal: 11`.

### Task 3: Rodar a regra (`src/lib/useSeen.ts`)

**Files:** Create `src/lib/useSeen.ts`, `src/lib/useSeen.test.tsx`; Modify `src/lib/useList.ts`, `src/App.tsx`

Em `useList.ts`, exportar:
```ts
/** Muda a lista fora de um componente; devolver a mesma lista não grava nada. */
export function updateList(change: (list: AnimeList) => AnimeList): void {
  const now = read()
  const next = change(now)
  if (next !== now) write(next)
}
```
`useSeen()` roda `updateList((l) => applySeen(l, loadWatched(), (k) => finishedAt(k)))` ao montar e a cada evento `storage` com chave `RESUME_KEY` ou `null`. Chamar `useSeen()` no começo de `Shell` (`src/App.tsx`): a janela do player (`#/player`) não monta o `Shell`, então só a janela principal grava.

- [ ] Testes que falham primeiro:
  - `terminar o vídeo atualiza a lista`: grava lista e `recordWatched`, monta o hook, chama `saveResume(chave, 1430, 1440)`; `loadList(localStorage)` mostra o progresso novo.
  - `não grava duas vezes`: `onWrite` recebe `STORAGE_KEY` uma vez só, mesmo com outro evento `storage` depois.
  - `o que terminou antes de abrir o app também conta`.
- [ ] Rodar também `src/lib/account` para confirmar que a sincronização continua verde.

### Task 4: O botão de continuar e o cartão

**Files:** Modify `src/components/EpisodeList.tsx`, `src/lib/watched.ts`; Test `EpisodeList.test.tsx`, `watched.test.ts`

Com o +1 automático, `currentEpisode` passa a devolver sempre "o seguinte" depois de um episódio terminado. Hoje, com `started` falso, `upNext` não confere se ele já saiu. Trocar o cálculo por:
```ts
const upNext =
  here === null ? null
  : !started ? nextOf(target(here - 1))
  : finished ? nextOf(target(here))
  : { target: target(here), gather: gather(here) }
```
`nextOf(target(here - 1))` devolve o episódio `here` só se ele existe e já saiu.

Em `continueItems`, série terminada mostraria "Ep 15 de 62" no lugar de "T2 · Ep 5". Usar `progressLabel` só quando a lista passou do episódio visto:
```ts
const moved = listIsNewer(w, entry) && !(w.kind && w.ordinal === entry.progress)
const subtitle = moved ? progressLabel(entry) : episodeText(w.episode) + rest
```

- [ ] Testes que falham primeiro:
  - `viu o último que saiu: não oferece o que ainda não estreou`: `nextAiringEpisode.episode = 6`, visto o 5, lista em 5 → não existe botão com "Ep 6".
  - `série terminada continua mostrando a temporada`: subtítulo "T2 · Ep 5".
- [ ] O teste que já existe (`o +1 na lista depois do último episódio…`) continua passando.

### Task 5: As marcas

**Files:** Modify `src/components/EpisodeList.tsx`, `src/pages/TitlePage.tsx`, `src/styles.css`; Create `src/components/SeenMark.tsx` + teste

```tsx
/** "✓ Visto" ou a barra do que já foi assistido. */
export default function SeenMark({ seen, resumeKey }: { seen: boolean; resumeKey: string })
```
- Visto: `<span className="chip episode-seen">✓ Visto</span>`.
- Parado no meio: `<span className="episode-progress" style={{ '--done': '50%' }}>` com `<span className="sr-only">Parou em {formatTime(resumePosition(resumeKey) ?? null)}</span>`.
- Senão, nada.

O componente entra em `.episode-meta`, antes dos botões. No anime: `episodeSeen(inList, e.number, isFinished(target(e.number).title))`. Na série: `episodeSeen(entry, target.ordinal, isFinished(target.title))`, com `entry = useList().list[title.id]`. `useWatched()` já faz as duas páginas redesenharem quando as posições mudam. A barra usa `--accent` e `--line`, com 3 px.

- [ ] Testes que falham primeiro:
  - `episódios até o progresso da lista aparecem como vistos`: progresso 2, 3 episódios → dois "✓ Visto".
  - `episódio terminado fora da lista também aparece como visto`.
  - `episódio parado no meio diz onde parou`: texto "Parou em 12:00".
  - `sem lista e sem posição, nenhuma marca`.

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run` e `npm run build`.
- [ ] **Site** (`npm run dev`): com lista e posições de exemplo no `localStorage`, conferir as marcas no anime e na série, em 390 px e em 1280 px.
- [ ] **PC** (`npm run app`): pular para os últimos 40 s de um episódio, deixar acabar, voltar e ver "Ep N" na lista. Baixar o progresso à mão, reabrir o app e ver que ficou.
- [ ] **Android** (`npm run build:android`, `npm run apk:debug`): o mesmo, incluindo passar para o próximo pelo cartão "Próximo".

## Fica de fora

- Botão "marcar visto até aqui" em cada episódio.
- Filme de anime: a posição usa o nome em romaji, e a lista pode guardar o nome em inglês. Ele aparece como visto na própria página, mas não muda na lista.
- Filmes em "Continuar assistindo".
- Android: "Próximo episódio" apertado antes de 95% do vídeo não conta como visto; no PC conta. O plano `2026-12-22-pular-abertura.md` iguala os dois.
- Avisar o AniList, o MyAnimeList ou o Trakt.

# "Continuar assistindo" com os últimos episódios: plano

> Executado inline (superpowers:executing-plans), em TDD.

**Goal:** a linha "Continuar assistindo" da tela inicial mostra o último episódio tocado de cada anime e série, além dos itens "Assistindo" da Minha lista.

**Architecture:** as regras ficam em `src/lib/watched.ts`, em funções puras testadas no vitest: gravar, esconder, juntar com a lista e montar o texto. `useAutoPlay` grava quando um episódio começa a tocar, e a tela inicial só lê. A sincronização usa o mecanismo de `resume` (o carimbo mais novo ganha).

**Tech Stack:** React 19, TypeScript, vitest + Testing Library, Supabase (só o check de `user_data.kind`).

**Spec:** `docs/superpowers/specs/2026-12-22-continuar-assistindo-design.md`

## Global Constraints

- Textos em português: "Continuar assistindo", "Ep N", "T2 · Ep N", "faltam N min", "×" com rótulo "Tirar X de Continuar assistindo".
- Filmes não entram.
- Nada chega ao Supabase hospedado sem um OK separado do dono. O arquivo de migração é criado, mas não aplicado.
- O ramo é `continuar-assistindo`. Push só com OK.

## Review Focus

1. **Item escondido com "×" e a conta juntando com outro aparelho:** na junção (`mergeKind('watched')`), o carimbo mais novo vence (Task 2). No uso normal, a conta guarda a cópia inteira mais recente, como em `resume` e `list`. Por isso, um aparelho que não baixou a mudança e grava logo depois pode trazer o item de volta.
2. **Registro vazio, quebrado ou com itens sem campos:** a tela inicial abre sem erro (Task 1: `loadWatched` com lixo).
3. **Mesmo título na lista e no histórico:** aparece uma vez (Task 1: `continueItems`).
4. **Episódio que acabou ou não tem posição:** sem "faltam" (Task 1: `continueItems` sem `resume`).
5. **Mais de 20 títulos:** ficam os 20 mais recentes (Task 1).

---

### Task 1: Registro dos títulos assistidos (`src/lib/watched.ts`)

- Test: `src/lib/watched.test.ts`. Ele cobre:
  - `recordWatched`: grava e atualiza o episódio, e tira o `hidden`;
  - `hideWatched`;
  - `loadWatched` com JSON quebrado ou item inválido;
  - `episodeText("5")` = "Ep 5" e `episodeText("2:5")` = "T2 · Ep 5";
  - `continueItems`:
    - ordem por `at`;
    - limite de 20 e sem escondidos;
    - lista "Assistindo" depois, sem repetir, com `listId`;
    - "faltam N min" a partir de `resume`.
- Produces:
  - `WATCHED_KEY = 'aniradar:watched:v1'`;
  - `interface WatchedShow { id: number | string; kind?: 'series'; title: string; cover: string }`;
  - `recordWatched(show, episodeKey, resumeKey, storage?, now?)` e `hideWatched(id, storage?, now?)`;
  - `loadWatched(storage)`;
  - `continueItems(watched, list, resumeLeft)` → `{ key, to, title, cover, subtitle, listId?, removable }[]`;
  - `resumeLeft(key, storage?)` em `resume.ts`, que dá os segundos que faltam ou `undefined`.

### Task 2: Conta (`watched` como tipo sincronizado)

- `SyncKind` e `SYNC_KINDS` ganham `watched`, e `mergeKind('watched')` = `newestPerKey(..., 'at')`.
- Migração `supabase/migrations/<timestamp>_watched.sql`, criada com `supabase migration new watched` e no formato da de `prefs`. **Não aplicar.**
- Test: `data.test.ts`. O item escondido mais novo vence o visível mais antigo.

### Task 3: Gravar ao tocar

- `useAutoPlay(show?: WatchedShow)`: em `watch()`, quando há `show`, chama `recordWatched(show, target.key, target.title)`.
- `EpisodeList` passa o anime, exceto `media.format === 'MOVIE'`. `TitlePage` passa a série, nunca o filme.
- Test: no teste existente do `useAutoPlay` (ou em um novo), tocar um episódio grava o registro, e tocar sem `show` não grava.

### Task 4: A linha na tela inicial

- `useWatched()` com `useSyncExternalStore`, como `useList`, ouvindo `storage`.
- `Home`:
  - a linha usa `continueItems`;
  - os cartões de `listId` têm o "+1";
  - os `removable` têm o "×", que chama `hideWatched`.
- Test (`Home` ou `App.test.tsx`):
  - com um registro gravado, a linha mostra o título e "Ep 5 · faltam 12 min";
  - o "×" tira o título da linha.

### Fechamento

- `suite-dub.sh` (tsc, vitest, JVM) passa.
- Conferir a linha no site local (preview) com um registro de exemplo e tirar um print.
- Revisão final do ramo por um revisor separado.
- Pedir ao dono o OK para a migração e para o push.

# Pular abertura, recapitulação e créditos: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Não verificado (ler antes):**
1. No Android, li no código da biblioteca que o leitor de MKV do Media3 1.11.2 põe os capítulos em `Format.metadata`, mas não rodei com um arquivo real. A Task 6 começa por esse teste. Se falhar, o Android usa só as bases da internet, e o resto do plano vale igual.
2. AniSkip e TheIntroDB não têm termos de uso que eu tenha achado. São gratuitas e sem chave, mas podem mudar ou sair do ar.
3. Não medi quantos episódios as bases cobrem.

**Goal:** no trecho da abertura, da recapitulação ou dos créditos, o player mostra um botão para pular (tecla S no PC). Quem quiser liga "Pular sozinho".

**Architecture:** a página busca os trechos quando o vídeo é pedido e manda para o player por um canal próprio, sem atrasar o início. O player junta com os capítulos do arquivo, que valem mais por serem daquele arquivo, e confere com a duração real. As regras ficam em `src/lib/skip.ts` e `SkipParts.kt`, com os mesmos casos de teste.

**Tech Stack:** React 19, TypeScript, Electron 45, mpv por JSON IPC, Kotlin, Media3 1.11.2.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 2)

## Base técnica conferida

| O quê | Resultado do teste |
|---|---|
| `GET https://api.aniskip.com/v2/skip-times/{malId}/{ep}?types=op&types=ed&types=recap&types=mixed-op&types=mixed-ed&episodeLength=0` | 200 com `{found, results:[{interval:{startTime,endTime}, skipType, episodeLength}]}`; sem dados, 404 com `found:false`. Libera qualquer página (CORS `*`). Limite de 120 por minuto. |
| `GET https://api.theintrodb.org/v4/media?imdb_id=tt0944947&season=1&episode=2&details=true` | 200 com `{group_duration_ms, intro:[{start_ms,end_ms}], recap?, credits:[{start_ms,end_ms:null}]}`. Sem dados, 404 com `code`. Filme: sem `season` e `episode`. Libera `app://aniradar`, `https://localhost` e o site. |
| Limites da TheIntroDB sem chave (documentação da API) | 30 pedidos em 10 s e 5000 por dia, por IP |
| mpv, propriedade `chapter-list` | `[{title,time}]`: só o começo de cada capítulo |
| Media3, `androidx.media3.extractor.metadata.Chapter` | `getStartTimeMs`, `getEndTimeMs`, `isHidden`, `getTitle` |

Referências: https://api.aniskip.com/openapi.json, https://api.theintrodb.org/, https://github.com/mpv-player/mpv/blob/master/DOCS/man/input.rst, https://developer.android.com/blog/posts/media3-1-11-whats-new

## O que a pessoa vê

- Botão "Pular abertura", "Pular recapitulação" ou "Pular créditos" no canto direito, durante o trecho, mesmo com os controles escondidos. No PC a tecla S faz o mesmo.
- Créditos que vão até o fim, com próximo episódio: em vez de pular, o cartão "Próximo" aparece quando os créditos começam.
- Em Minha conta, Preferências: "Pular aberturas sozinho", desligado por padrão. Ligado, pula uma vez por trecho e mostra "Abertura pulada" com "Voltar". Só pula sozinho quando os tempos são deste arquivo ou de um com a mesma duração.
- Sem dados para o episódio, nada aparece.

## Global Constraints

- Nenhuma falha destas bases pode atrasar, parar ou dar erro no vídeo: tempo máximo de 8 s e falha vira lista vazia.
- Nunca mandar nome, e-mail ou título: só o número do MyAnimeList ou do IMDb, a temporada e o episódio.
- Só leitura: o app não envia tempos para as bases.
- A Política de privacidade muda (Task 7) só com o OK do dono.
- Ramo próprio. Push só com OK.

## Review Focus

1. **Trecho de outro corte do episódio:** não pula sozinho e, longe demais, nem mostra o botão (Task 1, `fitParts`).
2. **Capítulo "Intro" que é a cena antes da abertura** (Task 1, `chapterParts`).
3. **Trocar de episódio enquanto a resposta não chegou:** os trechos do anterior não podem cair no novo (Task 3).
4. **Voltar para dentro da abertura depois de pular sozinho:** não pula de novo (Task 4).
5. **Preferências na conta:** `ptDub` e campos desconhecidos continuam (Task 5).

---

### Task 1: As regras (`src/lib/skip.ts`)

**Files:** Create `src/lib/skip.ts`, `src/lib/skip.test.ts`

**Produces:**
```ts
export type SkipKind = 'intro' | 'recap' | 'credits'
export interface SkipPart {
  kind: SkipKind
  /** segundos */
  start: number
  /** null: vai até o fim do vídeo */
  end: number | null
  /** duração do vídeo em que o trecho foi medido */
  length?: number
}
export interface FittedPart { kind: SkipKind; start: number; end: number; exact: boolean }
export type SkipQuery = { malId: number; episode: number } | { imdbId: string; season?: number; episode?: number }

export const EXACT_SECS = 5
export const NEAR_SECS = 60
export const SKIP_LABEL: Record<SkipKind, string> // 'Pular abertura', 'Pular recapitulação', 'Pular créditos'

export function parseAniSkip(data: unknown): SkipPart[]
export function parseIntroDb(data: unknown): SkipPart[]
export function chapterParts(chapters: { title?: string; time: number }[], duration: number | null): SkipPart[]
export function fitParts(chapters: SkipPart[], online: SkipPart[], duration: number | null): FittedPart[]
export function partAt(parts: FittedPart[], time: number): FittedPart | null
export function reachesEnd(part: FittedPart, duration: number): boolean
/** Nunca rejeita: sem resposta, []. Guarda a resposta na memória. */
export function fetchParts(q: SkipQuery): Promise<SkipPart[]>
export function clearSkipCache(): void
```
Regras:
- `parseAniSkip`: `op` e `mixed-op` são `intro`; `ed` e `mixed-ed` são `credits`; `recap` é `recap`. `length` vem de `episodeLength` quando maior que 0.
- `parseIntroDb`: milissegundos viram segundos; `start_ms` ausente vira 0; `length = group_duration_ms / 1000`; `preview` é ignorado.
- `chapterParts`: o fim é o começo do capítulo seguinte, ou a duração. Nome inteiro, sem acento e sem maiúscula:
  - `intro`: `op`, `op1`, `opening`, `abertura`. `intro` só vale se nenhum outro capítulo é abertura e ele dura de 20 a 180 s.
  - `credits`: `ed`, `ed1`, `ending`, `encerramento`, `credits`, `creditos`, `outro`.
  - `recap`: `recap`, `resumo`, `previously`.
- `fitParts`: para cada tipo, se há capítulo, usa só ele, com `exact: true`. Senão usa o da internet com a duração mais próxima: diferença de até 5 s é `exact: true`; até 60 s, ou sem `length`, é `exact: false`; mais que isso, sai. Trecho com menos de 5 s, ou fora do vídeo, sai. Abertura e recapitulação com mais de 300 s saem. Sem duração, `[]`.
- `partAt`: `start <= time < end - 2`.
- `reachesEnd`: `duration - part.end <= 15`.

- [ ] Testes que falham primeiro:
  - `lê os trechos do AniSkip`, `404 do AniSkip vira lista vazia`.
  - `lê os trechos da TheIntroDB`: com a resposta da tabela acima, `credits.end` é `null` e `length` é `3315`.
  - `capítulos OP e ED viram trechos com fim no capítulo seguinte`.
  - `"Intro" antes de "OP" é a cena inicial, não a abertura`.
  - `capítulo do arquivo vence a internet`.
  - `mesma duração: exato; 40 s de diferença: só botão; 90 s: nada`.
  - `duas medições: fica a de duração mais próxima`.
  - `os 2 últimos segundos não mostram o botão`.
  - `pedido que falha ou demora devolve lista vazia` (com `fetch` falso).
  - `o mesmo episódio não pede de novo`.
  - `só manda números`: o endereço pedido não contém o título.

### Task 2: Capítulos no estado do player do PC

**Files:** Modify `src/lib/playerState.ts` (+ teste)

- `PlayerState` ganha `chapters: { title?: string; time: number }[]`; `INITIAL_STATE.chapters = []`; `OBSERVED` ganha `'chapter-list'` no fim, para não mudar os números dos pedidos que já existem; `applyProperty` ganha o caso, com `parseChapters`, que ignora item sem tempo.
- [ ] Teste: `lê os capítulos e ignora lixo`.
- [ ] Rodar `electron/mpv.test.ts`: um teste ou outro pode comparar o estado inteiro e precisar do campo novo.

### Task 3: Da página ao player

**Files:** Modify `src/lib/desktop.ts`, `electron/preload.cjs`, `electron/main.ts`, `electron/guard.ts` (+ teste), `src/lib/android.ts` (+ teste), `src/lib/useAutoPlay.ts` (+ teste), `src/components/EpisodeList.tsx`, `src/pages/TitlePage.tsx`

- `PlayTarget` ganha `skip?: SkipQuery`. `EpisodeList`: `idMal != null ? { malId: idMal, episode: n } : undefined`. `TitlePage`: `{ imdbId: title.id, season, episode }`, e no filme só `imdbId`.
- `DesktopBridge.mpv` ganha `parts?(p: { title: string; parts: SkipPart[]; auto: boolean }): Promise<void>`. É opcional, para os testes que montam a ponte à mão.
- Em `watch()`, logo depois do `prepare`, sem `await`:
```ts
if (target.skip) {
  void fetchParts(target.skip).then((parts) => {
    if (my === run.current && parts.length) void desktop()?.mpv.parts?.({ title: target.title, parts, auto: !!readPrefs(localStorage).skipAuto })
  })
}
```
- `electron/guard.ts`: `cleanParts(v: unknown): SkipPart[]` aceita só os três tipos, números finitos de 0 a 86400 e no máximo 20 itens.
- `electron/main.ts`: guarda `let parts: { title: string; list: SkipPart[]; auto: boolean } | null`. O canal `mpv:parts` preenche e manda `player:parts` para a janela. O pedido pode chegar antes do `prepare`, que espera `locateMpv`; por isso guarda pelo título e só entrega se `playerSession?.title` for igual. `showSession` entrega de novo quando os títulos batem. `player:session` passa a devolver também `parts`. Limpar no `closed` da janela.
- `preload.cjs`: `mpv.parts` e `player.onParts`. `PlayerBridge.onParts?` e `session()` acompanham em `desktop.ts`.
- `android.ts`: `parts: (p) => plugin.parts(p)`.

- [ ] Testes que falham primeiro:
  - `useAutoPlay`: `pede os trechos do episódio e manda ao player`; `trocou de episódio antes da resposta: não manda`; `sem trechos, não manda nada`. Usar `vi.mock('./skip')`.
  - `guard`: `trecho inválido não passa`.
  - `android.test.ts`: `repassa os trechos ao plugin`.
  - `EpisodeList` e `TitlePage`: o alvo leva `skip` com os números certos; anime sem número do MAL não leva.

### Task 4: O botão no player do PC

**Files:** Modify `src/pages/Player.tsx`, `src/components/PlayerView.tsx`, `src/styles.css` + testes

- `Player.tsx` guarda `online` (de `session()` e `onParts`), limpa quando o título muda e calcula `parts = fitParts(chapterParts(state.chapters, state.duration), online, state.duration)`.
- `PlayerView` ganha `parts?: FittedPart[]` e `autoSkip?: boolean`.
  - `const part = state.started && !state.ended ? partAt(parts, state.time) : null`.
  - `const creditsEnd = part?.kind === 'credits' && reachesEnd(part, state.duration ?? 0)`.
  - `upNext` vale também quando `creditsEnd`, com as outras condições de hoje.
  - O botão aparece se `part && !creditsEnd`: `<button className="btn btn-primary vp-skip">` com `SKIP_LABEL`. Clique: `seek` para `part.end`.
  - Tecla `s`, sem Shift: pula; em `creditsEnd` com próximo, chama `onNext`.
  - Automático: se `autoSkip && part.exact && part.kind !== 'credits'` e o trecho ainda não foi pulado neste título (`useRef<Set<string>>` com `kind:start`), pula e mostra um aviso `.vp-toast` por 5 s, com "Voltar", que faz `seek` para `part.start`. O conjunto zera quando `title` muda.
- `.vp-skip` fica onde está `.vp-upnext`; os dois nunca aparecem juntos.

- [ ] Testes que falham primeiro (`PlayerView.test.tsx`):
  - `na abertura mostra o botão e pula para o fim dela`: manda `{type:'seek', to: 180}`.
  - `a tecla S pula`; `fora do trecho, S não faz nada`.
  - `créditos até o fim com próximo: mostra o cartão Próximo mais cedo`.
  - `créditos com cena depois: mostra Pular créditos`.
  - `pular sozinho: uma vez só, com Voltar`.
  - `tempo que não é deste arquivo não pula sozinho, mas mostra o botão`.
- [ ] `Player.test.tsx`: `trechos de outro título são ignorados`.

### Task 5: A preferência

**Files:** Modify `src/lib/prefs.ts`, `src/pages/Account.tsx`; Create `src/components/SkipToggle.tsx` + testes

Se o plano `2026-12-22-aparencia-legenda.md` já foi feito, a parte de `readPrefs` existe: só acrescentar `skipAuto`.

- `Prefs` ganha `skipAuto?: boolean`.
- `readPrefs` passa a manter os campos que não conhece e a jogar fora só os conhecidos com valor inválido:
```ts
const { ptDub, skipAuto, ...rest } = data as Record<string, unknown>
return {
  ...rest,
  ...(typeof ptDub === 'boolean' ? { ptDub } : {}),
  ...(typeof skipAuto === 'boolean' ? { skipAuto } : {}),
} as Prefs
```
- `SkipToggle`: igual ao `DubToggle`, com "Pular aberturas sozinho".

- [ ] Testes: `opção que esta versão não conhece sobrevive a ler e gravar`; `valor inválido vira opção desligada`; `SkipToggle grava sem apagar o dublado`.

### Task 6: Android

**Files:** Create `android/app/src/main/java/com/vin1lima/vistream/player/SkipParts.kt`, `android/app/src/test/java/com/vin1lima/vistream/player/SkipPartsTest.kt`, `android/app/src/androidTest/java/com/vin1lima/vistream/player/SkipTest.kt`; Modify `PlayerSession.kt`, `PlayerActivity.kt`, `ViStreamPlugin.kt`, `res/layout/player_overlay.xml`

- [ ] **Primeiro, a prova:** `SkipTest.capitulosDoMkvChegam` toca um MKV com capítulos "Intro", "OP" e "Parte A" e espera os três em `onTracksChanged`, lendo `group.getTrackFormat(i).metadata` e filtrando `Chapter`. O arquivo é `androidTest/assets/capitulos.mkv`, curto e feito para o teste. Neste PC não há `ffmpeg` nem `mkvmerge` no PATH; o executor pede ao dono antes de instalar algo ou gera o arquivo em outro lugar. Se o teste falhar, tirar os capítulos do Android e anotar aqui.
- `SkipParts.kt`: `SkipPart`, `FittedPart`, `chapterParts`, `fitParts`, `partAt`, `reachesEnd`, com as regras e os números da Task 1.
- `PlayerBus`: `internal var parts: SkipData?` e `fun parts(d: SkipData)`, com `data class SkipData(title, parts, auto)`. Zera junto com `session`. `PlayerActivity` só usa se `title == session?.title`.
- `ViStreamPlugin.parts(call)`: lê `title`, `auto` e a lista `parts`, com a mesma limpeza de `cleanParts`.
- Botão `player_skip` (`PlayerButton.Primary`), no lugar de `player_upnext`, `visibility="gone"`.
- `PlayerActivity.updateSkip()`, chamada em `everySecond` antes de `updateUpNext()`. O automático usa um conjunto que zera em `showSession` com vídeo novo. `updateUpNext()` também mostra o cartão quando os créditos vão até o fim.
- `goNext()`: antes de `events.next()`, manda `progress(chave, duração, duração)` em vez de `sendProgress()`, se o vídeo começou e há duração. O PC já faz isso em `Player.tsx` (`onNext`). Sem isso, passar nos créditos não conta como visto.

- [ ] Testes JVM (`SkipPartsTest`): os mesmos casos de `chapterParts`, `fitParts`, `partAt` e `reachesEnd` da Task 1.
- [ ] Testes no aparelho: `botaoPulaAAbertura` (a posição passa do fim do trecho sem pausar) e `proximoNosCreditosContaComoVisto`.

### Task 7: Política de privacidade (só com OK do dono)

**Files:** Modify `src/pages/Legal.tsx`, `src/lib/legal.ts`

- No parágrafo "Para mostrar o catálogo e tocar os vídeos…", acrescentar AniSkip e TheIntroDB à lista e a frase: "Para pular aberturas, o app pergunta o episódio pelo número dele."
- Mudar `LEGAL_UPDATED`. O dono decide se `TERMS_VERSION` muda, o que faz todos aceitarem de novo.
- Se o dono não quiser a mudança: entregar só os capítulos do arquivo, tirando `fetchParts` de `useAutoPlay`.

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build`; em `android/`, `./gradlew.bat testDebugUnitTest` e `connectedDebugAndroidTest` (este desinstala o app do aparelho).
- [ ] **PC:** um anime com abertura cadastrada, uma série e um filme; botão, tecla S, automático ligado e desligado, com a internet cortada depois de abrir.
- [ ] **Android:** o mesmo, conferindo o botão com o dedo e em tela larga.
- [ ] **Site:** nada muda no player; só a opção em Minha conta.

## Fica de fora

- Pular no player do site.
- Marcar ou corrigir os tempos pelo app.
- Descobrir a abertura pelo som, como o Plex faz: precisa de vários episódios baixados.
- Mostrar os capítulos na barra de tempo.
- A base IntroDB (`api.introdb.app`): só libera páginas do próprio site.

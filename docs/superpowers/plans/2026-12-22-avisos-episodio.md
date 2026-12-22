# Aviso de episódio novo: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Não verificado (ler antes):**
1. Nenhum aviso foi mostrado de verdade, nem no Windows nem no Android.
2. Os fabricantes de celular podem atrasar ou parar a tarefa em segundo plano. A documentação do Android só garante o intervalo mínimo, não a hora.
3. O WorkManager 2.12.0 existe no repositório do Google, mas não foi compilado com este projeto.

**Goal:** avisar quando sai um episódio de um anime ou série que está "Assistindo" na lista.

**Architecture:** uma função pura decide o que é novo. No PC, a página confere a cada 30 min com o app aberto, e o processo principal mostra o aviso do Windows. No Android, uma tarefa do WorkManager confere a cada 6 horas, mesmo com o app fechado, usando os números dos títulos que a página deixou guardados no aparelho.

**Tech Stack:** React 19, TypeScript, Electron 45 (`Notification`), Kotlin, androidx.work 2.12.0 (**biblioteca nova, precisa do OK do dono**).

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 7)

O PC (Tasks 1 a 3) e o Android (Task 4) podem ser entregues separados.

## Base técnica conferida

- `getAiringSchedule(ids, from, to)` (`src/api/anilist.ts`) dá os episódios de anime num intervalo; devolve até 50.
- `getTitle('series', id).episodes[].released` (`src/api/cinemeta.ts`) dá a estreia de cada episódio de série.
- Electron: no Windows, o aviso exige um atalho no Menu Iniciar com o mesmo identificador do app (https://github.com/electron/electron/blob/main/docs/tutorial/notifications.md). O instalador do electron-builder já grava o `appId` nos atalhos (`WinShell::SetLnkAUMI`, em `app-builder-lib/templates/nsis/include/installer.nsh`), e `appId` é `com.vin1lima.vistream`. Falta `app.setAppUserModelId`.
- `electron/guard.ts` recusa avisos pedidos pela página. Por isso o aviso sai do processo principal, e essa trava não muda.
- Android: intervalo mínimo de 15 min (https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work). `POST_NOTIFICATIONS` já está no manifesto, e `PlayerActivity` já pede a permissão no primeiro vídeo.
- Capacitor 9.2: `Plugin.handleOnNewIntent`, `requestPermissionForAlias` e `notifyListeners(evento, dados, true)` existem.

## O que a pessoa vê

- Em Minha conta, Preferências: "Avisar quando sair episódio novo". Desligado por padrão e guardado só naquele aparelho.
  - PC: "Os avisos aparecem enquanto o ViStream estiver aberto."
  - Android: "O celular confere algumas vezes por dia. O aviso pode demorar."
  - Site: a opção não aparece.
- O aviso: "Frieren" e "O episódio 5 foi ao ar." Vários do mesmo título: "Os episódios 5 a 7 foram ao ar." Mais de 3 títulos de uma vez: um aviso só, "4 títulos com episódio novo", que abre a tela inicial.
- Clicar abre a página do título já no episódio.
- Ao ligar a opção, nada antigo é avisado.
- O texto diz "foi ao ar", não "disponível": o app sabe a hora da estreia, não a da sua fonte.

## Global Constraints

- Só títulos com status `WATCHING`. Séries: no máximo 20, as mexidas por último, porque cada uma é um pedido.
- Nada vai para a conta: a opção fica em `aniradar:notices:v1`, fora de `SYNC_KINDS`.
- No Android ficam no aparelho só os números e nomes dos títulos acompanhados. Desligar a opção ou sair da conta apaga.
- Com o player aberto, os avisos do PC esperam ele fechar.
- Ramo próprio. Push só com OK.

## Review Focus

1. **O mesmo episódio duas vezes:** pela hora, por dois aparelhos ou por adiamento. Cada aparelho guarda os já avisados (Task 1).
2. **App fechado por semanas:** olha no máximo 7 dias para trás (Task 1).
3. **Endereço do clique:** só caminhos do próprio app (Task 2).
4. **Sair da conta no Android:** a tarefa para e a lista some (Task 4).
5. **Permissão negada:** a opção volta para desligada e diz como liberar (Task 4).

---

### Task 1: O que é novo (`src/lib/notices.ts`)

**Files:** Create `src/lib/notices.ts`, `src/lib/notices.test.ts`

```ts
export const NOTICES_KEY = 'aniradar:notices:v1'
export interface NoticeState { on: boolean; /** ms da última conferida */ last: number; /** "id:episódio" já avisados, os 300 últimos */ told: string[] }
export interface Aired { id: number | string; kind?: 'series'; title: string; /** "5" ou "2:5" */ episode: string; at: number }
export interface Notice { title: string; body: string; link: string }

export function readNotices(storage: Storage): NoticeState
export function saveNotices(storage: Storage, s: NoticeState): void
/** Intervalo a conferir: da última vez até agora, no máximo 7 dias. */
export function noticeWindow(s: NoticeState, now: number): { from: number; to: number }
export function pickNew(s: NoticeState, aired: Aired[], now: number): { fresh: Aired[]; next: NoticeState }
export function toNotices(fresh: Aired[]): Notice[]
/** Os episódios lançados no intervalo, das duas fontes. Rejeita se as duas falharem. */
export function fetchAired(list: AnimeList, from: number, to: number): Promise<Aired[]>
```
- Links: `/anime/{id}?ep={n}` e `/titulo/series/{id}?ep={t}%3A{n}`, como `linkOf` em `watched.ts`.
- `fetchAired` usa `Promise.allSettled`. Se uma fonte falhar, `last` não avança, para conferir de novo; `told` evita repetir.
- `getAiringSchedule` recebe segundos; `released` é texto ISO.
- `getAiringSchedule` guarda a resposta por 5 min pela mesma pergunta: como `to` muda, não atrapalha.

- [ ] Testes que falham primeiro:
  - `episódio que saiu desde a última vez é novo`; `já avisado não repete`.
  - `três semanas fechado: olha só 7 dias`.
  - `três episódios do mesmo título viram um aviso`: "Os episódios 5 a 7 foram ao ar."
  - `quatro títulos viram um aviso só`, com link `/`.
  - `só quem está Assistindo`; `no máximo 20 séries`.
  - `uma fonte falha: avisa da outra e não avança a hora`.
  - `dado quebrado vale como desligado`.

### Task 2: O aviso no Windows

**Files:** Modify `electron/main.ts`, `electron/preload.cjs`, `electron/guard.ts` (+ teste), `src/lib/desktop.ts`

- `DesktopBridge.notices?: { show(n: Notice): Promise<void>; onOpen(cb: (link: string) => void): () => void }`. O Android ganha outros métodos na Task 4.
- `main.ts`: `app.setAppUserModelId('com.vin1lima.vistream')` só com `app.isPackaged`, antes de `whenReady`.
- `handle('notices:show', …)`: `text()` no título e no corpo; `appLink(link)` no endereço; `Notification.isSupported()`. Guardar os avisos num `Set` até `click`, `close` ou `failed`, senão somem da memória e o clique não chega.
- Com `player` aberto, pôr numa fila e mostrar no `closed` da janela do player.
- No clique: `win.show()`, `restore()` se minimizada, `focus()` e `win.webContents.send('notices:open', link)`.
- `guard.ts`: `appLink(v: unknown): string | null` aceita só `/`, `/anime/\d+` e `/titulo/(movie|series)/tt\d+`, com `?ep=` opcional de números e `%3A`.

- [ ] Testes (`guard.test.ts`): `só abre páginas do app`: recusa `https://…`, `//x`, `javascript:` e `/conta`.

### Task 3: Conferir com o app aberto

**Files:** Create `src/lib/useNotices.ts` + teste, `src/components/NoticeToggle.tsx` + teste; Modify `src/App.tsx`, `src/pages/Account.tsx`

- `useNotices()` no `Shell`: com `desktop()?.platform === 'windows'` e a opção ligada, confere 10 s depois de abrir e a cada 30 min. Ouve `onOpen` e navega.
- `NoticeToggle` liga com `{ on: true, last: Date.now(), told: [] }`. Não aparece quando `desktop()?.notices` não existe.

- [ ] Testes que falham primeiro:
  - `ligado: mostra o aviso do episódio novo`; `desligado: nem pergunta às fontes`.
  - `no site não faz nada`.
  - `ao ligar, o que já saiu não vira aviso`.
  - `clicar no aviso abre a página`.

### Task 4: Android, com o app fechado (precisa do OK para a biblioteca)

**Files:** Modify `android/app/build.gradle`, `AndroidManifest.xml` se o build pedir, `ViStreamPlugin.kt`, `MainActivity.kt` se preciso, `src/lib/android.ts` (+ teste), `src/lib/useNotices.ts`; Create `android/app/src/main/java/com/vin1lima/vistream/notices/{Following.kt,NewEpisodes.kt,NewEpisodesWorker.kt}`, `android/app/src/test/java/com/vin1lima/vistream/notices/NewEpisodesTest.kt`

- `implementation 'androidx.work:work-runtime:2.12.0'`.
- Ponte: `notices.follow?(f: { on: boolean; anime: { id: number; title: string }[]; series: { id: string; title: string }[] }): Promise<{ allowed: boolean }>`. A página chama ao ligar ou desligar, quando a lista muda e, com `on: false`, ao sair da conta.
- `Following.kt`: guarda em `SharedPreferences` (`notices`) a lista, a última hora e os já avisados. `on: false` apaga tudo e cancela a tarefa.
- `NewEpisodesWorker : Worker`: `enqueueUniquePeriodicWork("novos-episodios", UPDATE, …)`, 6 horas, `NetworkType.CONNECTED`.
  - Uma consulta ao AniList com `airingSchedules(mediaId_in, airingAt_greater, airingAt_lesser, sort: TIME)` e uma ao Cinemeta por série (até 20), com `HttpURLConnection` e tempo máximo de 20 s.
  - Falha de rede: `Result.retry()`; resposta estranha: `Result.success()` sem avançar a hora.
- `NewEpisodes.kt`: funções puras `parseAirings(json)`, `parseSeries(json, from, to)`, `pickNew`, `texts`, com os mesmos casos da Task 1. A data do Cinemeta é ISO com `Z`: `Instant.parse` (minSdk 26).
- Canal próprio: `episodes`, "Episódios novos", importância padrão. Ícone e abertura como em `HelperService`.
- Clique: `PendingIntent` com `FLAG_IMMUTABLE` para `MainActivity` e `putExtra("open", link)`. `ViStreamPlugin.load()` lê o intent da abertura, `handleOnNewIntent` lê o do app já aberto, e os dois chamam `notifyListeners("open", …, true)`. Conferir o link com a mesma regra de `appLink`.
- Permissão: `@CapacitorPlugin(permissions = [Permission(strings = [POST_NOTIFICATIONS], alias = "notifications")])` e `requestPermissionForAlias` no Android 13 ou mais novo. Negada: `allowed: false`, e a opção mostra "O Android não deixou. Libere em Configurações, Apps, ViStream, Notificações."

- [ ] Testes JVM que falham primeiro: `leOsEpisodiosDoAniList`, `leAEstreiaDaSerie`, `naoRepete`, `respostaQuebradaNaoAvisa`, `linkDeForaNaoAbre`.
- [ ] `android.test.ts`: `manda a lista ao ligar e apaga ao desligar`.
- [ ] No aparelho: `adb shell cmd jobscheduler run -f com.vin1lima.vistream <id>` com a hora guardada recuada; aviso com o app fechado; clique abre o episódio.

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build`, `./gradlew.bat testDebugUnitTest`.
- [ ] **PC:** precisa ser a versão instalada (`npm run dist`), porque rodando do código o Windows pode não mostrar. Conferir também com "Não incomodar" ligado.
- [ ] **Android:** com o app fechado, com economia de bateria e depois de reiniciar o celular.
- [ ] Política: não há dado novo na conta nem serviço novo. Conferir com o dono se quer citar a lista guardada no celular em "Neste computador".

## Fica de fora

- Avisar no PC com o app fechado: pediria ficar na bandeja ou abrir com o Windows.
- Avisos no site.
- Avisar quando a sua fonte já tem o vídeo: cada conferida perguntaria a todos os add-ons.
- Filmes, sequências anunciadas e resumo por e-mail.

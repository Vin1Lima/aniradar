# "Ainda está assistindo?" e timer de dormir: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Goal:** se ninguém mexe no player por vários episódios, ele pergunta antes de abrir o próximo. E a pessoa pode pedir para o vídeo parar depois de um tempo ou no fim do episódio.

**Architecture:** tudo fica no player, sem banco, conta ou internet. As regras são funções pequenas (`src/lib/autoNext.ts` e `AutoNext.kt`). No PC, `PlayerView` guarda o contador e o timer: ele continua montado de um episódio para o outro. No Android, quem guarda é `PlayerActivity`, que também fica aberta na troca.

**Tech Stack:** React 19, TypeScript, Kotlin, Media3 1.11.2.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 6)

**Não verificado:** não testei num aparelho se a tela do Android apaga depois da pausa. O código de hoje (`updateScreen`) já solta a tela com o vídeo pausado.

## O que a pessoa vê

**Pergunta.** Depois de pelo menos 3 episódios abertos sozinhos e 90 minutos sem mexer, no fim do episódio aparece "Ainda está assistindo?", com "Continuar assistindo" e "Voltar ao ViStream". O próximo não começa. Mexer no mouse, no teclado ou na tela zera a conta.

São os números que a Netflix publica para TVs: 3 episódios e 90 minutos (https://help.netflix.com/en/node/114059). O Plex usa 2 horas (https://support.plex.tv/articles/htpc-settings/).

**Timer.** No menu de áudio e legendas, seção "Parar de tocar": "Nunca", "15 min", "30 min", "45 min", "1 h", "No fim do episódio". Quando chega a hora, o vídeo pausa e aparece "O timer acabou", com "Continuar assistindo". O timer vale até o player fechar e não fica guardado.

## Global Constraints

- O timer nunca fecha o app nem perde a posição: só pausa.
- A pergunta só aparece no fim de um episódio, nunca no meio.
- Ramo próprio. Push só com OK.

## Review Focus

1. **Mouse parado:** o Chromium pode mandar `pointermove` sem o mouse andar, quando a tela muda embaixo dele. Só conta se a posição mudou (Task 2).
2. **Troca de episódio:** `title` muda e o componente continua. O contador e o timer não podem zerar aí (Task 2).
3. **Timer no fim do episódio e contagem do próximo:** só um manda; o timer vence (Tasks 2 e 3).
4. **Pausado quando o timer acaba:** mostra o aviso e não volta a tocar (Task 2).

---

### Task 1: As regras (`src/lib/autoNext.ts`)

**Files:** Create `src/lib/autoNext.ts`, `src/lib/autoNext.test.ts`

```ts
export const ASK_AFTER_EPISODES = 3
export const ASK_AFTER_MS = 90 * 60_000
/** `auto`: episódios que começaram sozinhos desde o último toque. */
export const shouldAsk = (auto: number, idleMs: number): boolean => auto >= ASK_AFTER_EPISODES && idleMs >= ASK_AFTER_MS

export type Sleep = { at: number } | 'episode' | null
export const SLEEP_MINUTES = [15, 30, 45, 60]
/** "Parar de tocar em 12 min"; "no fim do episódio"; null sem timer. */
export function sleepText(s: Sleep, now: number): string | null
```
- [ ] Testes que falham primeiro:
  - `3 episódios e 90 minutos: pergunta`; `3 episódios curtos em 40 minutos: não`; `90 minutos num filme só: não`.
  - `texto do timer arredonda para cima`: faltando 61 s, "Parar de tocar em 2 min".

### Task 2: Player do PC

**Files:** Modify `src/components/PlayerView.tsx`, `src/styles.css`; Test `src/components/PlayerView.test.tsx`

- Novos: `auto = useRef(0)`, `lastInput = useRef(Date.now())`, `lastPoint = useRef('')`, `[asking, setAsking]`, `[sleep, setSleep]`, `[slept, setSlept]`.
- `touched()` zera `auto` e atualiza `lastInput`. É chamada no `keydown`, no `onWheel`, no `onPointerDown` e no `onPointerMove` só se `${e.clientX},${e.clientY}` mudou. `poke` continua como está.
- No efeito do fim (`state.ended && hasNext && !dismissed`):
```ts
if (sleep === 'episode') { setSleep(null); setSlept(true); return }
if (shouldAsk(auto.current, Date.now() - lastInput.current)) { setAsking(true); return }
setAsking(false)
setCountdown(AUTO_NEXT_SECS)
```
  `sleep` fica numa `ref`, para mudar o timer não refazer a contagem. Vídeo sem próximo (filme) com "No fim do episódio": só limpa o timer.
- Quando `countdown` chega a 0: `auto.current++` antes de `onNext()`.
- Efeito que troca de `title`: também `setAsking(false)` e `setSlept(false)`. Não mexe em `auto` nem em `sleep`.
- Timer por tempo: `setInterval` de 1 s enquanto `sleep` tem `at`. Ao passar da hora: `onCommand({ type: 'pause', value: true })`, `setSleep(null)`, `setSlept(true)`. A janela do player já usa `backgroundThrottling: false`.
- Cartões, no lugar do cartão de fim:
  - `asking`: título "Ainda está assistindo?", texto "Próximo: {next}", "Continuar assistindo" (`touched()` e `onNext()`) e "Voltar ao ViStream".
  - `slept`: título "O timer acabou". "Continuar assistindo" chama `onNext()` se o episódio terminou e há próximo; senão manda `pause: false`. `role="status"` nos dois.
- `TracksMenu` ganha `sleep`, `onSleep` e a seção "Parar de tocar", com `vp-chip` e `aria-pressed`. Com timer ligado, mostrar `sleepText` embaixo. A seção usa a mesma regra de largura de `.vp-speeds`.

- [ ] Testes que falham primeiro, com relógio falso:
  - `depois de 3 episódios sozinhos e 90 min, pergunta em vez de contar`: três rodadas trocando `title` e `state`; na 4ª, "Ainda está assistindo?" aparece e `onNext` não é chamado.
  - `mexer no mouse zera a conta`; `pointermove na mesma posição não zera`.
  - `Continuar assistindo abre o próximo`.
  - `timer de 15 min pausa e avisa`: manda `{ type: 'pause', value: true }`.
  - `no fim do episódio: não abre o próximo`.
  - `o timer continua no episódio seguinte`.
  - `cancelar o timer`: "Nunca" e nada acontece depois.
- [ ] Os testes atuais do próximo episódio continuam verdes.

### Task 3: Android

**Files:** Create `android/app/src/main/java/com/vin1lima/vistream/player/AutoNext.kt`, `android/app/src/test/java/com/vin1lima/vistream/player/AutoNextTest.kt`; Modify `PlayerActivity.kt`, `res/layout/player_tracks.xml`, `res/layout/player_overlay.xml`; Test `android/app/src/androidTest/java/com/vin1lima/vistream/player/SleepTest.kt`

- `AutoNext.kt`: `shouldAsk`, `SLEEP_MINUTES` e `sleepText`, com os mesmos números e casos.
- `PlayerActivity`: `autoStarted`, `lastTouch = SystemClock.elapsedRealtime()`, `sleepAt: Long?`, `sleepAtEnd: Boolean`.
  - `dispatchTouchEvent` já existe: atualizar `lastTouch` e zerar `autoStarted` em `ACTION_DOWN`. Criar `dispatchKeyEvent` com o mesmo, para teclado e controle.
  - `everySecond`: se a contagem chega ao fim, `autoStarted++` antes de `goNext()`. Se `sleepAt` passou, `player.pause()`, `sleepAt = null` e mostrar o cartão.
  - Em `STATE_ENDED`: na mesma ordem do PC (timer, pergunta, contagem). `showEnd()` ganha o estado do cartão: `NORMAL`, `ASK` ou `SLEPT`, que muda `player_end_title` e o texto de `player_end_next`.
  - `player_end_next` com o timer acabado no meio do vídeo: `player.play()` e esconder o cartão. `showEnd()` hoje sai se o vídeo não terminou; o estado `SLEPT` precisa passar.
- `player_tracks.xml`: título "Parar de tocar" e um `LinearLayout` `player_tracks_sleep` depois da velocidade, montado em `renderTracks()` com `R.style.PlayerSpeed`. São 6 botões: usar duas linhas de 3 e conferir a altura em celular pequeno deitado.

- [ ] Testes JVM: `perguntaSoComOsDois`, `textoArredondaParaCima`.
- [ ] No aparelho (`SleepTest`): `noFimDoEpisodioNaoAbreOProximo`, usando um arquivo curto dos `assets`; `timerPausaSemFechar`, com o timer ajustado para 1 s pelo teste.

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `./gradlew.bat testDebugUnitTest`, `connectedDebugAndroidTest`.
- [ ] **PC:** num build de teste com números menores (1 episódio, 1 min), ver a pergunta. Conferir o timer com a janela minimizada.
- [ ] **Android:** timer de 15 min com a tela ligada: pausa e a tela apaga no tempo normal do celular.

## Fica de fora

- Player do site: não passa de episódio sozinho.
- Desligar a pergunta nas preferências. Se incomodar, entra depois.
- Baixar o volume aos poucos antes de parar.
- Desligar o computador.

# Aparência da legenda: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Não verificado (ler antes):** no Android conferi que as funções existem na biblioteca que o projeto usa, mas não vi o resultado na tela. No PC vi: rodei o mpv 0.42 com os argumentos abaixo e olhei a imagem, com legenda SRT e com ASS.

**Goal:** a pessoa escolhe tamanho, cor, fundo e altura da legenda, e a escolha vale em todos os vídeos e aparelhos dela.

**Architecture:** a escolha é um campo novo nas preferências (`prefs.sub`). Uma função pura a transforma em ajustes do mpv, usados ao abrir o vídeo e ao mudar no meio. No Android, outra função pura a transforma em ajustes do `SubtitleView`.

**Tech Stack:** React 19, TypeScript, Electron 45, mpv, Kotlin, Media3 1.11.2.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 3)

## O que a pessoa vê

Em Minha conta, Preferências, "Legenda", com uma amostra ao lado. No PC, os mesmos botões no menu "Áudio e legendas" do player, mudando na hora.

| Opção | Escolhas (a primeira é a de hoje) |
|---|---|
| Tamanho | Normal, Pequena, Grande, Muito grande |
| Cor | Branca, Amarela |
| Fundo | Sem fundo, Escuro, Preto |
| Altura | Embaixo, Mais alta |
| Usar também nas legendas com estilo próprio | Desligado, Ligado. Explicação: "Muitos animes trazem a legenda já com cores e posição. Ligado, a sua escolha vale também nelas, mas algum letreiro pode ficar fora do lugar." |

## Base técnica conferida

- Mudam com o vídeo tocando: `sub-scale`, `sub-pos`, `sub-color`, `sub-back-color`, `sub-border-style`, `sub-ass-override`. Manual: https://github.com/mpv-player/mpv/blob/master/DOCS/man/options.rst
- `--sub-color=#FFE94A --sub-border-style=background-box --sub-back-color=#CC000000 --sub-shadow-offset=4 --sub-scale=1.5 --sub-pos=88` em SRT: texto amarelo maior, em caixa escura, mais alto. A cor com transparência é `#AARRGGBB`.
- O mesmo em ASS, sem `sub-ass-override=force`: só o tamanho muda. Com `force`: a fala muda toda, e o letreiro posicionado do teste ficou no lugar e com a cor dele.
- Media3 `SubtitleView`: `setFractionalTextSize`, `setStyle(CaptionStyleCompat)`, `setBottomPaddingFraction`, `setApplyEmbeddedStyles`, `setApplyEmbeddedFontSizes`; constantes `DEFAULT_TEXT_SIZE_FRACTION` e `DEFAULT_BOTTOM_PADDING_FRACTION`.

## Global Constraints

- Sem escolha feita, nenhum argumento novo vai ao mpv e nada muda no Android.
- O que chega ao processo principal é conferido de novo; texto livre nunca vira argumento do mpv.
- Sem mudança no banco: `prefs` já existe.
- Ramo próprio. Push só com OK.

## Review Focus

1. **O mpv trava e reabre (`recover`):** a escolha feita no meio do vídeo continua (Task 3).
2. **Voltar tudo ao normal com o vídeo aberto:** cada ajuste volta ao padrão, não só o último (Task 2).
3. **Conta com app antigo:** a 0.7.1 apaga `sub` da conta se a pessoa mudar "Preferir dublado" nela. Não dá para corrigir na versão antiga; esta versão não repete o problema (Task 1).
4. **Valor estranho vindo da conta:** vira o padrão (Task 1).

---

### Task 1: A preferência

**Files:** Create `src/lib/subStyle.ts` + `src/lib/subStyle.test.ts`; Modify `src/lib/prefs.ts` + teste

```ts
export interface SubStyle {
  size?: 'small' | 'large' | 'huge'
  color?: 'yellow'
  back?: 'shade' | 'solid'
  raised?: true
  /** vale também nas legendas com estilo próprio (ASS) */
  force?: true
}
/** Só os valores que existem; {} se nada serve. */
export function cleanSubStyle(v: unknown): SubStyle
```
Ausente quer dizer o padrão de hoje. `Prefs` ganha `sub?: SubStyle`, e `readPrefs` mantém os campos que não conhece:
```ts
const { ptDub, sub, ...rest } = data as Record<string, unknown>
const style = cleanSubStyle(sub)
return {
  ...rest,
  ...(typeof ptDub === 'boolean' ? { ptDub } : {}),
  ...(Object.keys(style).length ? { sub: style } : {}),
} as Prefs
```
Se o plano `2026-12-22-pular-abertura.md` já foi feito, manter também `skipAuto`.

- [ ] Testes que falham primeiro:
  - `valor desconhecido some, os outros ficam`: `cleanSubStyle({ size: 'gigante', color: 'yellow' })` é `{ color: 'yellow' }`.
  - `lixo vira o padrão`: `null`, `[]` e `'x'` dão `{}`.
  - `opção que esta versão não conhece sobrevive a ler e gravar` (`prefs.test.ts`).
  - Os testes atuais de `prefs.test.ts` continuam passando.

### Task 2: Ajustes do mpv

**Files:** Modify `src/lib/subStyle.ts` + teste

```ts
/** Todos os ajustes, com o valor padrão onde nada foi escolhido. */
export function mpvSubProps(s: SubStyle): [name: string, value: string | number][]
/** Só o que difere do padrão, como argumentos: "--sub-scale=1.3". */
export function mpvSubArgs(s: SubStyle): string[]
```
| Propriedade | Padrão | Escolhas |
|---|---|---|
| `sub-scale` | 1 | `small` 0.8, `large` 1.3, `huge` 1.6 |
| `sub-color` | `#FFFFFFFF` | `yellow` `#FFFFE94A` |
| `sub-border-style` | `outline-and-shadow` | `background-box` com qualquer fundo |
| `sub-back-color` | ler do mpv | `shade` `#99000000`, `solid` `#FF000000` |
| `sub-shadow-offset` | 0 | 4 com qualquer fundo |
| `sub-pos` | 100 | `raised` 88 |
| `sub-ass-override` | `scale` | `force` |

- [ ] O manual não diz o padrão de `sub-back-color`. Antes de escrevê-lo, rodar `mpv --no-config --idle=yes` com um canal próprio e pedir `sub-back-color`. Anotar o valor no código.
- [ ] Testes que falham primeiro:
  - `sem escolha, nenhum argumento`: `mpvSubArgs({})` é `[]`.
  - `grande e amarela com fundo`: contém os quatro argumentos esperados.
  - `voltar ao normal manda todos os padrões`: `mpvSubProps({})` tem as sete propriedades.

### Task 3: Player do PC

**Files:** Modify `src/lib/playerState.ts`, `electron/mpv.ts` (+ teste), `electron/main.ts`, `src/lib/desktop.ts`, `src/components/DesktopPlayer.tsx` (+ teste), `src/pages/Player.tsx`, `src/components/PlayerView.tsx` (+ teste)

- `PlayOptions.sub?: SubStyle`; `mpvArgs` acrescenta `...mpvSubArgs(opts.sub ?? {})` antes de `'--'`.
- `PlayerCommand` ganha `{ type: 'sub-style'; style: SubStyle }`. `mpvCommand` devolve um comando só, então `MpvController.command` trata antes:
```ts
if (cmd?.type === 'sub-style') {
  const style = cleanSubStyle(cmd.style)
  for (const [name, value] of mpvSubProps(style)) this.write(['set_property', name, value])
  // se o mpv travar e for reaberto, a escolha continua
  if (this.opened) this.opened.opts = { ...this.opened.opts, sub: style }
  return
}
```
- `main.ts`, em `mpv:play`: `sub: cleanSubStyle(opts.sub)`.
- `DesktopBridge.mpv.play` aceita `sub?: SubStyle`. `DesktopPlayer` passa `readPrefs(localStorage).sub` só quando existe, como faz com `dub`.
- `Player.tsx` usa `usePrefs()`: mudar grava (`save({ ...prefs, sub })`) e manda `sub-style`. A janela do player usa o mesmo `localStorage` da principal, e a sincronização já ouve `storage`.
- `TracksMenu` ganha a seção "Aparência da legenda" com `vp-chip`, por um componente novo `src/components/SubStyleOptions.tsx` (`{ value, onChange, chipClass }`), usado também na Task 4.

- [ ] Testes que falham primeiro:
  - `mpv.test.ts`: `abre com a aparência escolhida`; `mudar no meio manda as propriedades`; `reaberto depois de travar, mantém a aparência`, partindo do teste de `recover` que já existe.
  - `DesktopPlayer.test.tsx`: `manda a aparência da legenda`; `sem escolha, não manda o campo`.
  - `PlayerView.test.tsx`: `escolher Grande manda o comando e grava`.

### Task 4: Minha conta

**Files:** Modify `src/pages/Account.tsx`, `src/styles.css`; Create `src/components/SubStyleSettings.tsx` + teste

- `fieldset` com `legend` "Legenda", `SubStyleOptions` e a amostra: um quadro escuro com "Assim a legenda vai aparecer." usando as mesmas cores. A amostra tem `aria-hidden`.
- Texto: "Vale no app do PC e no celular. No celular, a mudança aparece no próximo vídeo."
- [ ] Testes: `muda o tamanho sem apagar o dublado`; `cada botão diz se está escolhido` (`aria-pressed`).

### Task 5: Android

**Files:** Create `android/app/src/main/java/com/vin1lima/vistream/player/SubStyle.kt`, `android/app/src/test/java/com/vin1lima/vistream/player/SubStyleTest.kt`; Modify `PlayerSession.kt`, `ViStreamPlugin.kt`, `PlayerActivity.kt`

```kotlin
data class SubStyle(val size: Float = 1f, val yellow: Boolean = false, val back: Int = 0, val raised: Boolean = false, val force: Boolean = false)
fun subStyle(size: String?, color: String?, back: String?, raised: Boolean, force: Boolean): SubStyle
```
- `PlayOptions.sub: SubStyle`; `ViStreamPlugin.play` lê `call.getObject("sub")`.
- `PlayerActivity.play()` aplica em `view.subtitleView`, sempre, para o vídeo seguinte voltar ao normal se for o caso:
  - `setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * size)`;
  - `setBottomPaddingFraction(if (raised) 0.16f else SubtitleView.DEFAULT_BOTTOM_PADDING_FRACTION)`;
  - com alguma cor ou fundo, `setStyle(CaptionStyleCompat(cor, fundo, Color.TRANSPARENT, EDGE_TYPE_OUTLINE, Color.BLACK, null))`; sem nenhum, `setUserDefaultStyle()`, que respeita a aparência escolhida no Android;
  - `setApplyEmbeddedStyles(!force)` e `setApplyEmbeddedFontSizes(!force)`.
- [ ] Antes de mudar, anotar como a legenda aparece hoje: o padrão do `PlayerView` pode já usar os ajustes do sistema.
- [ ] Testes JVM: `semEscolhaFicaOPadrao`, `valorDesconhecidoViraPadrao`, `grandeAmarelaComFundo`.
- [ ] No aparelho: prints com SRT e com ASS, cada um no padrão, com tudo ligado e com "legendas com estilo próprio".

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build`, `./gradlew.bat testDebugUnitTest`.
- [ ] **PC:** SRT e ASS, mudar no meio, fechar e abrir outro vídeo, em tela cheia numa cena clara.
- [ ] **Android:** abrir um vídeo depois de mudar em Minha conta.
- [ ] **Site:** a opção aparece e grava; o player do site não usa.

## Fica de fora

- Escolher a fonte e cores livres.
- Legenda em imagem (PGS, de Blu-ray): cor e fundo não mudam.
- Mudar a aparência dentro do player do Android.
- Atraso da legenda no Android.

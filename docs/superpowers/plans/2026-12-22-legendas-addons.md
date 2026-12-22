# Legendas de add-ons: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans ou superpowers:subagent-driven-development, tarefa por tarefa, em TDD.

**Não verificado (ler antes):**
1. **Android:** não sei se uma legenda que não baixa derruba o vídeo. A Task 5 começa por esse teste. Se derrubar, o Android fica de fora e o PC sai sozinho.
2. O mpv baixou a legenda de um servidor local de teste. Não testei com a legenda de um add-on real dentro do mpv; o arquivo respondeu 200 como `application/x-subrip` em UTF-8.
3. Não testei se as legendas acertam o tempo com as versões que o app escolhe.

**Goal:** quem adicionou um add-on de legendas do Stremio escolhe, no player, uma legenda em português que não vem no arquivo.

**Architecture:** a página pergunta aos add-ons de legenda enquanto o vídeo abre e manda a lista ao player. No PC, escolher uma manda o mpv baixar. No Android, as opções entram com o vídeo e só baixam quando escolhidas.

**Tech Stack:** React 19, TypeScript, Electron 45, mpv, Kotlin, Media3 1.11.2.

**Spec:** `docs/superpowers/specs/2026-12-22-comparacao-servicos.md` (item 8)

## Limites

- Só filmes e séries. O add-on que testei procura pelo número do IMDb e devolveu lista vazia para o número do Kitsu; o app não tem o IMDb dos animes.
- O app não traz nem sugere nenhum add-on de legenda: a pessoa cola o endereço, como faz com os outros.

## Base técnica conferida

- O recurso `subtitles` é do protocolo do Stremio: `GET {base}/subtitles/{movie|series}/{id}.json` → `{ subtitles: [{ id, url, lang }] }` (https://stremio.github.io/stremio-addon-sdk/api).
- Num add-on público, um filme trouxe 299 legendas (13 `pob`, 5 `por`) e um episódio, 70 (7 `pob`, 1 `por`). Alguns itens trazem também `movieReleaseName` e `subtitleFileName`. Libera qualquer página.
- mpv, `["sub-add", url, "select", título, idioma]`: funciona e já liga a legenda.
- **Achado importante:** sem `"async": true`, o mpv não responde a mais nada até a legenda terminar de baixar. Com um servidor que demorou 9 s, os três pedidos feitos no meio só voltaram depois de 9 s. O vigia de `electron/mpv.ts` (`CHECK_MS`, 3 conferências) poderia achar que o player travou e reabrir. Com `"async": true`, os pedidos responderam na hora.
- Endereço que não responde: `error running command`, sem fechar.
- Media3: o código de `DefaultMediaSourceFactory` chama `enableLazyLoadingWithSingleTrack` para legendas externas, o que indica que elas só baixam quando escolhidas.

## O que a pessoa vê

- Na página Torrents, colar um add-on só de legendas passa a funcionar. A lista mostra "Legendas" ao lado do nome.
- No menu de legendas do PC, abaixo das do arquivo, "De add-ons": até 5 em português e 2 em inglês, com idioma, nome da versão e add-on.
- Escolheu: "Baixando a legenda…" e ela liga. Falhou: "Não deu para baixar esta legenda. Escolha outra." O vídeo não para.
- No Android, as mesmas opções aparecem no painel "Áudio e legenda".
- Nenhuma liga sozinha: pode ser de outra versão e ficar fora de tempo. O atraso da legenda, no PC, corrige diferenças fixas.

## Global Constraints

- A busca de legendas nunca atrasa o vídeo: roda ao lado, com o tempo máximo dos add-ons (15 s).
- Endereço de legenda passa por `playableUrl` no processo principal e por `isWebUrl` no Android.
- Add-on de legenda não é perguntado por vídeos e não aparece como fonte.
- Ramo próprio. Push só com OK.

## Review Focus

1. **App antigo na mesma conta:** a 0.7.1 vai perguntar vídeos ao add-on de legendas e mostrá-lo como fonte que falhou. Incômodo, mas nada quebra; dizer nas notas da versão.
2. **Add-on com os dois recursos** continua servindo vídeos (Task 1).
3. **Trocar de versão ou de episódio com a busca em andamento** (Task 2).
4. **O mpv trava e reabre:** a legenda baixada volta (Task 3).
5. **Padrões do dono:** um add-on de legenda com chave no endereço não vai para as contas dos convidados. `cleanAddon` já confere o endereço; acrescentar o caso no teste.

---

### Task 1: Aceitar o add-on

**Files:** Modify `src/lib/addons.ts` (+ teste), `src/lib/sources.ts` (+ teste), `src/components/AddonManager.tsx` (+ teste), `src/components/EpisodeList.tsx`, `src/pages/TitlePage.tsx`, `src/lib/account/data.test.ts`

- `Addon` ganha `subtitles?: true` e `streams?: false` (ausente quer dizer que entrega vídeos, como todos os já guardados).
- `parseManifest`: procura `stream` e `subtitles`, em texto ou em objeto. Sem nenhum, o erro muda para "O add-on X não entrega vídeos nem legendas." Só legendas: exige `tt` nos prefixos (do recurso ou do manifesto), se houver, e devolve `streams: false, subtitles: true`.
- `isAddon` aceita os campos novos só com esses valores.
- `export const givesVideos = (a: Addon) => a.streams !== false`. Usar em `addonServes`, no filtro `mal` de `gatherVersions` e onde se decide se há add-on: `canWatch` e `AddonHint` em `TitlePage`; `addons.length > 0` e `sources` em `EpisodeList`.
- Texto da página: "Cole o endereço do `manifest.json` de um add-on de torrents ou de legendas…".

- [ ] Testes que falham primeiro:
  - Trocar `recusa add-on só de legendas` por `aceita add-on só de legendas`: `streams` é `false` e `subtitles` é `true`.
  - `recusa add-on só de catálogo`: "não entrega vídeos nem legendas".
  - `add-on de vídeo e legenda serve para os dois`.
  - `add-on de legenda não é perguntado por vídeos` (`sources.test.ts`).
  - `só com add-on de legenda, a página ainda oferece adicionar um de vídeos` (`TitlePage.test.tsx`).
  - Trocar em `AddonManager.test.tsx` o caso do OpenSubtitles recusado.

### Task 2: Buscar as legendas (`src/lib/subtitles.ts`)

**Files:** Create `src/lib/subtitles.ts`, `src/lib/subtitles.test.ts`; Modify `src/lib/addons.ts` (exportar `fetchJson`), `src/lib/useAutoPlay.ts` (+ teste), `src/pages/TitlePage.tsx`, `src/lib/desktop.ts`

```ts
export interface WebSubtitle { url: string; lang: 'pt-BR' | 'pt' | 'en'; label: string }
/** Um add-on: só http(s) e só português e inglês. */
export function parseSubtitles(data: unknown, addon: string): (WebSubtitle & { release?: string })[]
/** As melhores para esta versão: até 5 em português e 2 em inglês. */
export function pickSubtitles(all: ReturnType<typeof parseSubtitles>, versionTitle: string): WebSubtitle[]
/** Nunca rejeita. */
export function fetchSubtitles(addons: Addon[], path: string, versionTitle: string): Promise<WebSubtitle[]>
```
- Idiomas: `pob`, `pt-br` e `ptbr` são `pt-BR`; `por` e `pt` são `pt`; `eng` e `en` são `en`.
- Ordem: português do Brasil, português, inglês. Dentro de cada um, mais palavras em comum entre `movieReleaseName` (ou `subtitleFileName`) e o nome da versão, com `norm`; a qualidade (`1080p`) e o grupo contam como palavras.
- `label`: "Nome da versão · nome do add-on"; sem nome, "Legenda 1 · nome do add-on".
- O caminho é `imdbStreamPath(...)`, igual ao dos vídeos.
- `PlayTarget` ganha `imdbPath?: string`, preenchido só em `TitlePage`. `watch()` busca sem esperar e entrega se `my === run.current`, por `mpv.subtitles?({ title, list })`. Trocar de versão ordena de novo com o nome novo; a resposta do add-on fica guardada por 5 min, como em `sources.ts`.

- [ ] Testes que falham primeiro:
  - `só português e inglês, com o Brasil primeiro`.
  - `a legenda da mesma versão vem antes`.
  - `no máximo 5 e 2`.
  - `endereço que não é http fica de fora`.
  - `add-on fora do ar vira lista vazia`.
  - `useAutoPlay`: `trocou de episódio antes da resposta: não manda`; `anime não procura`.

### Task 3: mpv

**Files:** Modify `src/lib/playerState.ts`, `electron/mpv.ts` (+ teste), `electron/main.ts`, `electron/guard.ts` (+ teste), `electron/preload.cjs`, `src/lib/desktop.ts`

- `PlayerCommand` ganha `{ type: 'add-sub'; url: string; lang: string; label: string }`, tratado em `MpvController.command` antes de `mpvCommand`:
```ts
const id = ++this.subRequest // começa em 1000: o vigia usa o 1
this.socket?.write(JSON.stringify({ command: ['sub-add', url, 'select', label, lang], request_id: id, async: true }) + '\n')
```
- `receive()` passa a olhar `request_id` e `error`. Sucesso: junta o endereço a `this.opened.opts.subFiles`, para `recover()` abrir de novo com ela, e manda `{ type: 'sub', ok: true, url }`. Falha: `{ type: 'sub', ok: false, url }`. `MpvEvent` ganha esse tipo.
- `playableUrl` confere o endereço em `main.ts`, no `player:command`, antes de passar.
- Lista: canal `mpv:subtitles`, guardado por título e entregue pelo mesmo caminho dos trechos em `2026-12-22-pular-abertura.md` (Task 3 dele). Se aquele plano ainda não foi feito, criar o caminho aqui: guardar por título, entregar quando o título bate, devolver em `player:session` e limpar ao fechar.
- `guard.ts`: `cleanSubtitles(v)`: até 10 itens, `playableUrl`, `lang` da lista e `label` com até 120 letras.

- [ ] Testes que falham primeiro (`mpv.test.ts`):
  - `legenda de fora é pedida sem travar o canal`: a linha escrita tem `"async":true`.
  - `legenda que falha avisa e não fecha o vídeo`.
  - `reaberto depois de travar, a legenda baixada volta`: os argumentos têm `--sub-file=` com o endereço.
  - `guard`: `file:// não passa`.

### Task 4: Menu do PC

**Files:** Modify `src/pages/Player.tsx`, `src/components/PlayerView.tsx`, `src/styles.css` + testes

- `TracksMenu` ganha `webSubs: WebSubtitle[]`, `loadingSub: string | null` e `subError: boolean`.
- Subtítulo `h4` "De add-ons" depois das faixas do arquivo. Clique manda `add-sub`. Enquanto baixa, os botões dessa parte ficam desligados e um `role="status"` diz "Baixando a legenda…".
- Depois de baixada, ela aparece entre as faixas (o mpv informa em `track-list`) e sai de "De add-ons".
- Limpar tudo quando o título ou a sessão muda.

- [ ] Testes: `mostra as legendas de add-ons e pede a escolhida`; `falha avisa e deixa escolher outra`; `sem add-on de legenda, a parte não aparece`.

### Task 5: Android

**Files:** Modify `PlayerSession.kt`, `ViStreamPlugin.kt`, `PlayerActivity.kt`, `src/lib/android.ts`, `src/components/DesktopPlayer.tsx`; Test `android/app/src/androidTest/java/com/vin1lima/vistream/player/WebSubtitlesTest.kt`

- [ ] **Primeiro, a prova:** `legendaQueNaoBaixaNaoDerrubaOVideo` toca `dual.mkv` com uma `SubtitleConfiguration` de um endereço local fechado, escolhe essa legenda e espera o vídeo continuar sem `onPlayerError`. E `legendaSoBaixaQuandoEscolhida`: um servidor local conta os pedidos; 0 antes da escolha, 1 depois. Se o primeiro falhar, parar aqui, deixar o Android de fora e anotar no topo.
- `PlayOptions.webSubs: List<WebSub>`; `play()` acrescenta as configurações às de `subFiles`, com `setMimeType` por `subtitleInfo` (SRT por padrão).
- Para nenhuma ligar sozinha: `setLanguage(null)` e `setLabel("Português (Brasil) · …")`, porque `setPreferredTextLanguage("pt")` escolheria pelo idioma. Conferir em `TrackMenu.textRows`: sem idioma a linha sai "Faixa N · rótulo". Acrescentar o caso em que o rótulo já basta, com teste em `TrackMenuTest`.
- As opções só entram junto com o vídeo. `DesktopPlayer` manda em `play` as que já chegaram; o torrent costuma levar mais tempo que a busca, mas isso não é garantido. Se chegarem depois, ficam para a próxima abertura.

- [ ] Testes: os dois da prova; `legendaDaInternetNaoLigaSozinha`; `rotuloSemIdiomaNaoViraFaixa` (JVM).

### Fechamento

- [ ] `npx tsc -b`, `npx vitest run`, `npm run build`, `./gradlew.bat testDebugUnitTest`, `connectedDebugAndroidTest`.
- [ ] **PC:** filme e episódio de série, com o add-on que o dono quiser usar; legenda boa, legenda que falha e troca de versão no meio.
- [ ] **Android:** o mesmo no painel.
- [ ] **Site:** o add-on pode ser adicionado; o player do site não usa.
- [ ] README: dizer que add-ons de legenda funcionam em filmes e séries.

## Fica de fora

- Animes, até existir um jeito confiável de achar o IMDb deles.
- Ligar a melhor legenda sozinha.
- Acertar o tempo da legenda automaticamente.
- Abrir um arquivo de legenda do computador.

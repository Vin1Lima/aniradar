# Player do Android: áudio e legenda juntos, torrent mais rápido — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No app Android, um painel único de áudio e legenda (com velocidade) e um torrent que começa a tocar mais rápido, com o tempo medido antes e depois.

**Architecture:** As regras (configuração do torrent, trackers, prazos por velocidade, textos de carregamento, nomes e lista de faixas) ficam em funções Kotlin puras, testadas na JVM. `LibtorrentEngine`, `HelperRuntime`, `MainActivity` e `PlayerActivity` só as aplicam. Um teste no aparelho, ligado só quando pedido, mede o tempo até a primeira imagem com o mesmo magnet.

**Tech Stack:** Kotlin, Media3 1.11.2 (ExoPlayer/UI), libtorrent4j 2.1.0-39, NanoHTTPD, JUnit4 (JVM e androidx.test no emulador `vistream35`).

**Spec:** `docs/superpowers/specs/2026-12-22-player-torrent-design.md`

## Global Constraints

- Ramo `player-torrent` (a partir do `main` 5d10ba8); nada vai ao GitHub sem OK do dono.
- Só Android: `src/`, `electron/` e o site não mudam.
- Textos do app em português, exatamente como no spec: "Áudio e legenda", "Desligada", "(forçada)", "não toca neste celular", "Velocidade", "Procurando pessoas que compartilham…", "N pessoas conectadas · X MB/s", "Ninguém compartilhando este arquivo agora. Tente outra versão.", "estéreo", "5.1", "7.1", "Faixa N".
- Não pode: pausar o vídeo ao trocar faixa; baixar sem a pessoa pedir; mudar a pausa de 10 min no fundo nem a pergunta dos dados móveis; mudar a escolha inicial de faixas (`checkLanguages`, "Preferir dublado").
- Ambiente: `export JAVA_HOME="C:/Program Files/Microsoft/jdk-21.0.13.103-hotspot" ANDROID_HOME="C:/Users/vinic/Android/Sdk"`; comandos gradle de dentro de `android/`.
- Testes JVM: `./gradlew.bat testDebugUnitTest --console=plain`. Testes no aparelho: `./gradlew.bat connectedDebugAndroidTest` (desinstala o app; o de release tem outra assinatura, então desinstale antes).
- Emulador: `vistream35`, headless, iniciado pelo executor e fechado só se foi ele quem ligou.
- Segredos: nunca ler nem mostrar senhas da chave; o `.apk` de release sai pelo `release.sh` do scratchpad.

## Review Focus

1. Vídeo sem faixas de legenda e com um só áudio: o painel abre, mostra "Desligada" e o único áudio, sem travar (Task 5: teste `soUmAudioSemLegenda`).
2. Faixa de áudio sem idioma (`und` ou nulo) e duas faixas com o mesmo idioma: as linhas não podem sair iguais (Task 5: teste `mesmoIdiomaGanhaRotuloOuNumero`).
3. Arquivo de estado do torrent vazio ou estragado: a sessão começa normal, sem erro (Task 3: teste `estadoEstragadoComecaSemEle`).
4. Velocidade 0 (ainda sem pessoas) e peças gigantes (16 MB): os prazos ficam entre 8 e 64 peças e nunca passam do fim do arquivo (Task 2: testes `semVelocidadeUsaOMinimo` e `naoPassaDoFimDoArquivo`).
5. Magnet que já tem alguns dos trackers públicos, ou com `tr` codificado: sem repetir (Task 2: teste `naoRepeteTracker`).

---

### Task 1: Medir o tempo até a primeira imagem (antes)

**Files:**
- Create: `android/app/src/androidTest/java/com/vin1lima/vistream/player/TimeToFirstFrameTest.kt`

**Interfaces:**
- Consumes: `HelperRuntime.url(context)`, rotas do ajudante `POST /torrents` (corpo com o magnet, `Origin` = `APP_ORIGIN` de `HelperServer`) e `GET /torrents/<hash>`, `PlayerBus.prepare/play`, `PlayOptions(url, title)`.
- Produces: o log `ViStream/tempo` com `metadados=<ms> primeiraImagem=<ms>` e as medianas "antes" no ledger.

- [ ] **Step 1: Escrever o teste**

`TimeToFirstFrameTest.mede()`: `assumeTrue(InstrumentationRegistry.getArguments().getString("measure") == "true")`. Com o magnet `magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10` (só o hash, como RSS sem tracker):
- liga o ajudante;
- adiciona o torrent;
- espera `ready` até 5 min (`metadados`);
- toca o maior arquivo de vídeo pelo `PlayerBus`;
- espera `onRenderedFirstFrame` até 5 min (`primeiraImagem`);
- faz `Log.i("ViStream/tempo", ...)` e `sendStatus` da instrumentação com os dois números.

Se a pergunta dos dados móveis aparecer no emulador, o teste marca "dados móveis permitidos nesta sessão" pela mesma API que o botão "Assistir" usa.

- [ ] **Step 2: Rodar 3 vezes, cada uma num processo novo**

Run (em `android/`): `./gradlew.bat installDebug installDebugAndroidTest`; depois 3× `adb shell am instrument -w -e class com.vin1lima.vistream.player.TimeToFirstFrameTest -e measure true com.vin1lima.vistream.test/androidx.test.runner.AndroidJUnitRunner`.
Expected: 3 linhas `metadados=… primeiraImagem=…`; anotar a mediana no ledger como "antes". Sem `-e measure true`, o teste é pulado (o `connectedDebugAndroidTest` normal continua sem rede).

- [ ] **Step 3: Commit**

`git add android/app/src/androidTest/java/com/vin1lima/vistream/player/TimeToFirstFrameTest.kt && git commit -m "Teste que mede o tempo até a primeira imagem do torrent"`

---

### Task 2: Configuração de streaming, trackers e prazos

**Files:**
- Create: `android/app/src/main/java/com/vin1lima/vistream/helper/StreamTuning.kt`
- Modify: `android/app/src/main/java/com/vin1lima/vistream/helper/LibtorrentEngine.kt`
- Test: `android/app/src/test/java/com/vin1lima/vistream/helper/StreamTuningTest.kt`

**Interfaces:**
- Produces (`object StreamTuning`):
  - `val INT_SETTINGS: List<Pair<String, Int>>`: nomes de `settings_pack.int_types`.
  - `val BOOL_SETTINGS: List<Pair<String, Boolean>>`
  - `val PUBLIC_TRACKERS: List<String>`: a lista do spec, na ordem.
  - `fun withTrackers(magnet: String): String`
  - `fun aheadPieces(pieceLength: Int, bytesPerSecond: Long): Int`
  - `fun edgePieces(firstPiece: Int, lastPiece: Int, pieceLength: Int): List<Int>`: começo (até 8 MB) e as 2 últimas.

- [ ] **Step 1: Testes que falham** (`StreamTuningTest`)
  - **`configuracaoDeStreaming`**:
    - `INT_SETTINGS.toMap()` igual a `mapOf("connections_limit" to 200, "connection_speed" to 50, "torrent_connect_boost" to 30, "request_queue_time" to 2, "max_out_request_queue" to 1500, "whole_pieces_threshold" to 5, "piece_timeout" to 10, "request_timeout" to 10, "peer_timeout" to 60, "min_reconnect_time" to 1)`;
    - `BOOL_SETTINGS.toMap()` igual a `mapOf("strict_end_game_mode" to false, "announce_to_all_trackers" to true, "announce_to_all_tiers" to true, "smooth_connects" to false)`.
  - **`colocaOsTrackersPublicos`**: `withTrackers("magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10")` contém `"&tr=" + URLEncoder.encode(t, "UTF-8")` para cada um dos 6 trackers.
  - **`naoRepeteTracker`**:
    - um magnet com `&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce` sai com esse tracker só 1 vez;
    - com `tr=udp://open.stealth.si:80/announce` sem codificar, também só 1 vez;
    - os outros 5 são acrescentados.
  - **`semVelocidadeUsaOMinimo`**: `aheadPieces(1_048_576, 0) == 8`.
  - **`acompanhaAVelocidade`**: `aheadPieces(1_048_576, 2_097_152) == 60`, que são 30 s × 2 MB/s ÷ 1 MB.
  - **`temTeto`**: `aheadPieces(262_144, 10_000_000) == 64`.
  - **`naoPassaDoFimDoArquivo`**: `edgePieces(10, 12, 16_777_216) == listOf(10, 11, 12)`, sem repetidos e em ordem.
  - **`comecoEFim`**: `edgePieces(0, 999, 1_048_576) == listOf(0,1,2,3,4,5,6,7, 998, 999)`.
- [ ] **Step 2:** Run `./gradlew.bat testDebugUnitTest --tests "*StreamTuningTest" --console=plain`. Expected: FAIL (não compila: `StreamTuning` não existe).
- [ ] **Step 3: Implementar `StreamTuning`.** `aheadPieces` = `ceil(30 * bytesPerSecond / pieceLength)` limitado a `[8, 64]`.
- [ ] **Step 4: Aplicar no `LibtorrentEngine`:**
  - **Configurações**: na `SettingsPack`, cada par vai por `setInteger(settings_pack.int_types.swigToEnum(...)`, ou pelo `valueOf(nome).swigValue()`, e por `setBoolean` (o mesmo para os booleanos). Fica `activeDownloads(1)`.
  - **`add`**: magnet passa por `withTrackers`; para `.torrent`, `addTracker(AnnounceEntry(url))` com cada tracker público depois do download.
  - **`open`**: depois das prioridades, `setPieceDeadline` para `edgePieces(primeira, última peça do arquivo, pieceLength)` com prazos `i * 200`.
  - **`waitFor`**: troca `AHEAD` por `aheadPieces(ti.pieceLength(), th.status().downloadRate().toLong())`.
- [ ] **Step 5:** Run `./gradlew.bat testDebugUnitTest --console=plain`. Expected: BUILD SUCCESSFUL, todos os testes passam.
- [ ] **Step 6:** Run `./gradlew.bat connectedDebugAndroidTest --console=plain` (inclui `LibtorrentEngineTest`). Expected: todos passam; o `TimeToFirstFrameTest` aparece como pulado.
- [ ] **Step 7: Commit** `"Torrent do celular: configuração de streaming, trackers públicos e prazos pela velocidade"`

---

### Task 3: Lembrar a rede e ligar o torrent cedo

**Files:**
- Create: `android/app/src/main/java/com/vin1lima/vistream/helper/StateStore.kt`
- Modify: `LibtorrentEngine.kt`, `HelperService.kt` (`HelperRuntime.url`), `MainActivity.kt`
- Test: `android/app/src/test/java/com/vin1lima/vistream/helper/StateStoreTest.kt`

**Interfaces:**
- Produces:
  - `class StateStore(private val file: File)`, com `fun read(): ByteArray?` e `fun write(bytes: ByteArray)`. A escrita é atômica: grava em `.tmp` e renomeia.
  - `LibtorrentEngine(root: File, state: StateStore? = null)` e `fun saveState()`.
  - `StreamTuning.DHT_BOOTSTRAP = "router.bittorrent.com:6881,dht.transmissionbt.com:6881,router.utorrent.com:6881,dht.libtorrent.org:25401"`.
- Consumes: `StreamTuning` (Task 2).

- [ ] **Step 1: Testes que falham** (`StateStoreTest`, com pasta temporária)
  - **`semArquivoDevolveNull`**: `read() == null`.
  - **`guardaELe`**: depois de `write(byteArrayOf(1,2,3))`, `read()` devolve `[1,2,3]`.
  - **`estadoEstragadoComecaSemEle`**: um arquivo de 0 bytes dá `read() == null`.
  - **`escritaNaoDeixaTemporario`**: depois de `write`, não existe `.tmp`.
- [ ] **Step 2:** Run `./gradlew.bat testDebugUnitTest --tests "*StateStoreTest" --console=plain`. Expected: FAIL (não compila).
- [ ] **Step 3: Implementar o `StateStore`.**
- [ ] **Step 4: Ligar no motor:**
  - **`init`**: `SessionParams(bytes)` quando `state?.read()` existe e não lança erro; senão usa `SessionParams(settings)`. Nos dois casos aplica as configurações da Task 2 e `setDhtBootstrapNodes(DHT_BOOTSTRAP)`.
  - **`saveState()`**: `state?.write(session.saveState())`, dentro de `runCatching`.
  - **`destroy()`**: salva antes de `session.stop()`.
  - **`add`**: agenda `saveState()` 120 s depois, com `java.util.Timer` daemon e uma tarefa só por vez.
  - **`HelperRuntime.url`**: cria `LibtorrentEngine(File(app.cacheDir, "torrents"), StateStore(File(app.filesDir, "torrent-state.bin")))`.
- [ ] **Step 5: Ligar cedo.** `MainActivity.onCreate`: `Thread { runCatching { HelperRuntime.url(applicationContext) } }.start()`. Não liga o serviço em primeiro plano, porque ele só liga quando há torrent.
- [ ] **Step 6:** Run JVM e no aparelho (como na Task 2). Expected: todos passam. Depois, `./gradlew.bat installDebug` e abrir o app: `adb shell run-as com.vin1lima.vistream ls files` mostra `torrent-state.bin` depois de fechar o app pelo botão voltar.
- [ ] **Step 7: Commit** `"Torrent do celular lembra a rede entre aberturas e liga junto com o app"`

---

### Task 4: Carregamento que explica e player que começa antes

**Files:**
- Create: `android/app/src/main/java/com/vin1lima/vistream/player/LoadingText.kt`
- Modify: `Loading.kt`, `PlayerActivity.kt`, `HelperService.kt` (`HelperRuntime.info`), `res/layout/player_overlay.xml`
- Test: `android/app/src/test/java/com/vin1lima/vistream/player/LoadingTextTest.kt`, `LoadingBufferTest.kt`

**Interfaces:**
- Produces:
  - `fun loadingLine(ready: Boolean, peers: Int, bytesPerSecond: Long, elapsedMs: Long): String`
  - `fun HelperRuntime.info(hash: String): TorrentStatusInfo?`
  - `Loading.BUFFER`: data class com `minMs=15_000, maxMs=60_000, playMs=1_500, rebufferMs=3_000`.
  - `Loading.loadControl(): DefaultLoadControl`
  - o `TextView` `player_status_detail`.

- [ ] **Step 1: Testes que falham**
  - **`LoadingTextTest`**:
    - `loadingLine(false, 0, 0, 5_000) == "Procurando pessoas que compartilham…"`;
    - `loadingLine(true, 12, 2_202_009, 8_000) == "12 pessoas conectadas · 2,1 MB/s"`;
    - `loadingLine(true, 1, 512_000, 8_000) == "1 pessoa conectada · 500 KB/s"`;
    - `loadingLine(true, 0, 0, 30_000) == "Ninguém compartilhando este arquivo agora. Tente outra versão."`;
    - `loadingLine(false, 0, 0, 31_000)` dá a mesma frase de ninguém compartilhando.
  - **`LoadingBufferTest`**:
    - `Loading.BUFFER == Loading.Buffer(15_000, 60_000, 1_500, 3_000)`;
    - `playMs <= minMs`, `rebufferMs <= minMs` e `minMs <= maxMs`, que são as regras do Media3.
- [ ] **Step 2:** Run `./gradlew.bat testDebugUnitTest --tests "*LoadingTextTest" --tests "*LoadingBufferTest" --console=plain`. Expected: FAIL (não compila).
- [ ] **Step 3: Implementar.**
  - **`loadingLine`**: MB/s com uma casa e vírgula (`Locale("pt","BR")`); abaixo de 1 MB/s, KB/s inteiro (1 KB = 1024 B); "pessoa" no singular.
  - **`loadControl()`**: `DefaultLoadControl.Builder().setBufferDurationsMs(minMs, maxMs, playMs, rebufferMs).build()`.
- [ ] **Step 4: No player:**
  - `ExoPlayer.Builder(this).setLoadControl(Loading.loadControl())`.
  - Abaixo de `player_status_title`, um `TextView` `player_status_detail` (14sp, `@color/vs_text_dim` se existir, senão `vs_text` com alpha 0.7).
  - **Enquanto `status` está visível e `helperFile(opts.url)` dá um hash**: o `everySecond` atualiza com `loadingLine(info.ready, info.numPeers, info.downloadSpeed, agora - inícioDoPlay)`.
  - **Para outros endereços**: a linha fica escondida.
- [ ] **Step 5:** Run JVM completo e no aparelho. Expected: todos passam.
- [ ] **Step 6: Commit** `"Player: carregamento mostra pessoas e velocidade e começa com menos vídeo carregado"`

---

### Task 5: Nomes e lista do painel de faixas

**Files:**
- Create: `android/app/src/main/java/com/vin1lima/vistream/player/TrackMenu.kt`
- Test: `android/app/src/test/java/com/vin1lima/vistream/player/TrackMenuTest.kt`

**Interfaces:**
- Produces:
  - `data class TrackOption(val group: Int, val track: Int, val language: String?, val label: String?, val channels: Int, val forced: Boolean, val supported: Boolean, val selected: Boolean)`
  - `data class TrackRow(val key: String, val text: String, val enabled: Boolean, val selected: Boolean, val group: Int, val track: Int)`. `key` é `"a:g:t"`, `"t:g:t"` ou `"t:off"`; `group = -1` em "Desligada".
  - `fun languageName(code: String?): String?`: português com inicial maiúscula; `pob`, `pt-BR` e `por` dão "Português"; nulo ou `und` dá null.
  - `fun audioRows(options: List<TrackOption>): List<TrackRow>`
  - `fun textRows(options: List<TrackOption>, textOff: Boolean): List<TrackRow>`
  - `val SPEEDS = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f)` e `fun speedText(s: Float): String`, que dá `"0,5"`, `"1"` e `"1,25"`.

- [ ] **Step 1: Testes que falham** (`TrackMenuTest`)
  - **`nomesEmPortugues`**:
    - `languageName("jpn") == "Japonês"`;
    - `languageName("en") == "Inglês"`;
    - `languageName("pob") == "Português"`;
    - `languageName("und") == null`.
  - **`audioComCanais`**: as opções `pt` com 6 canais e `ja` com 2 dão os textos `["Português (5.1)", "Japonês (estéreo)"]`. Com 8 canais, "(7.1)"; com 1 canal ou 0, sem parênteses.
  - **`naoTocaFicaApagado`**: um áudio `supported=false` vira `TrackRow(enabled=false)` com o texto terminando em `" — não toca neste celular"`.
  - **`legendaComDesligada`**:
    - `textRows([pt selecionada, en, pt forçada], textOff=false)` dá os textos `["Desligada", "Português", "Inglês", "Português (forçada)"]`, só a segunda selecionada;
    - com `textOff=true`, só "Desligada" fica selecionada.
  - **`mesmoIdiomaGanhaRotuloOuNumero`**:
    - dois áudios `ja` com rótulos "Comentário" e nulo dão `["Japonês", "Japonês · Comentário"]`, numa ordem estável pelo índice;
    - dois sem idioma e sem rótulo dão `["Faixa 1", "Faixa 2"]`;
    - dois `ja` sem rótulo dão `["Japonês 1", "Japonês 2"]`.
  - **`rotuloQueSoRepeteOIdiomaNaoAparece`**: `ja` com rótulo "Japanese" ou "Japonês" dá "Japonês".
  - **`soUmAudioSemLegenda`**: `audioRows` de uma opção dá uma linha, e `textRows(emptyList(), true)` dá `["Desligada"]` selecionada.
  - **`velocidades`**: `SPEEDS.map(::speedText) == listOf("0,5","0,75","1","1,25","1,5","2")`.
- [ ] **Step 2:** Run `./gradlew.bat testDebugUnitTest --tests "*TrackMenuTest" --console=plain`. Expected: FAIL (não compila).
- [ ] **Step 3: Implementar `TrackMenu.kt`**: `Locale.forLanguageTag(code).getDisplayLanguage(Locale("pt","BR"))` com a primeira letra maiúscula. Reaproveitar `isPortuguese` de `Languages.kt`.
- [ ] **Step 4:** Run JVM completo. Expected: todos passam.
- [ ] **Step 5: Commit** `"Painel de faixas: nomes em português e lista de áudio, legenda e velocidade"`

---

### Task 6: O painel "Áudio e legenda" no player

**Files:**
- Create: `android/app/src/main/res/layout/player_tracks.xml`, `android/app/src/main/res/drawable/ic_tracks.xml`
- Modify: `PlayerActivity.kt`, `res/layout/player_overlay.xml`, `res/values/player.xml` (estilos das linhas)
- Test: `android/app/src/androidTest/java/com/vin1lima/vistream/player/TracksPanelTest.kt`

**Interfaces:**
- Consumes: `TrackOption`, `audioRows`, `textRows`, `SPEEDS`, `speedText` (Task 5).
- Produces:
  - IDs `player_tracks_button`, `player_tracks_panel`, `player_tracks_audio`, `player_tracks_text` e `player_tracks_speed`. Os três últimos são `LinearLayout`s preenchidos com `RadioButton`/`TextView`, cada linha com `tag = row.key`.
  - `PlayerActivity.choose(row: TrackRow)` e `PlayerActivity.setSpeed(s: Float)`.

- [ ] **Step 1: Teste no aparelho que falha** (`TracksPanelTest`, no mesmo esquema do `DubTracksTest` com `dual.mkv`: jpn padrão, por, legenda por padrão)
  - **`trocaOAudioSemPausar`**:
    - toca, espera assentar e clica em `player_tracks_button`;
    - o painel fica visível, com a linha "Português" na coluna áudio;
    - clica nela: em até 3 s o áudio selecionado é `pt`, e `player.playWhenReady` continua `true`;
    - o painel continua visível.
  - **`desligaALegenda`**: clica em "Desligada" e nenhuma faixa de texto fica selecionada.
  - **`mudaAVelocidade`**: clica em "1,5" e `player.playbackParameters.speed == 1.5f`.
  - **`fechaComVoltar`**: com o painel aberto, `pressBack` fecha o painel e a Activity continua aberta.
  - **`semBotoesAntigos`**: o botão de legenda do Media3 (`androidx.media3.ui.R.id.exo_subtitle`) e a engrenagem (`exo_settings`) não estão visíveis.
- [ ] **Step 2:** Run `./gradlew.bat connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=com.vin1lima.vistream.player.TracksPanelTest --console=plain`. Expected: FAIL (os IDs não existem).
- [ ] **Step 3: Montar o painel.**
  - **Layout**: `player_tracks.xml` fica à direita, com largura de 60% da tela, fundo escuro como os cartões do player e duas colunas mais a linha de velocidade. Ele entra no `player_overlay.xml`, escondido.
  - **Botão**: no topo (`player_top`), com ícone e o texto "Áudio e legenda".
  - **Ao abrir**: monta as `TrackOption` de `player.currentTracks`. Cada grupo de áudio ou texto vira uma opção por faixa:
    - `language` vem de `format.language`, e `label` de `format.label`;
    - `channels` vem de `format.channelCount`;
    - `forced` é `selectionFlags and C.SELECTION_FLAG_FORCED != 0`;
    - `supported` é `group.isTrackSupported(i)`, e `selected` é `group.isTrackSelected(i)`.
  - **`textOff`**: `TRACK_TYPE_TEXT` em `disabledTrackTypes` ou nenhuma legenda selecionada.
  - **Atualização**: o painel é refeito a cada `onTracksChanged` enquanto está aberto.
- [ ] **Step 4: Escolher.** Tudo em `trackSelectionParameters.buildUpon()`:
  - **Áudio**: `setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, track))`.
  - **Legenda**: `setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)` e o override.
  - **"Desligada"**: `setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)`.
  - **Velocidade**: `player.setPlaybackSpeed(s)`.
  - **Sempre**: não chama `prepare`, `stop` nem `pause`.
  - **Ao trocar de vídeo** (`play(opts)`): limpa os overrides de áudio e de texto e `setTrackTypeDisabled(TEXT, false)` antes da regra de hoje, para valer só no vídeo atual. A regra do dublado continua igual.
- [ ] **Step 5: Abrir e fechar.**
  - **Fechar**: toque fora, botão voltar (o `OnBackPressedCallback` fecha o painel primeiro) ou 8 s sem toque. Cada toque no painel reinicia os 8 s.
  - **Botões do Media3**: `view.setShowSubtitleButton(false)`, e a engrenagem `exo_settings` fica com visibilidade `GONE`, reaplicada em `setControllerVisibilityListener`.
  - **Controles**: enquanto o painel está aberto, os controles do Media3 não se escondem (`view.controllerAutoShow`/`hideController` não são chamados pelo painel).
- [ ] **Step 6:** Run o `TracksPanelTest` (Expected: PASS) e depois `connectedDebugAndroidTest` completo (Expected: todos passam, inclusive `DubTracksTest`).
- [ ] **Step 7: Ver na tela.** Instalar o debug, tocar `dual.mkv` (copiado para `/sdcard/Download`) pelo app, abrir o painel e tirar um print com `adb exec-out screencap -p`. Expected: o painel como no desenho do spec, sem texto cortado.
- [ ] **Step 8: Commit** `"Player: painel único de áudio, legenda e velocidade"`

---

### Task 7: Medir depois, suíte completa e app instalado

**Files:**
- Modify: `README.md` (parágrafo do app Android: painel "Áudio e legenda" e torrent mais rápido)

- [ ] **Step 1: Medir depois.** Repetir a Task 1, Step 2, com o código final. Expected: 3 linhas; mediana no ledger como "depois". Se a primeira imagem não ficou mais rápida que antes, revisar Task 2 a 4 (sistemático: medir cada mudança desligada) antes de seguir.
- [ ] **Step 2: Suíte completa.** `suite-dub.sh` do scratchpad (tsc, vitest, JVM) e `connectedDebugAndroidTest`. Expected: tudo passa; os números vão no ledger.
- [ ] **Step 3: README** com 2 a 3 frases.
- [ ] **Step 4: App de release no emulador:** desinstalar o debug e rodar `release.sh`. Expected: "Success"; o app abre e o painel aparece.
- [ ] **Step 5: Commit** `"README: painel de áudio e legenda e torrent mais rápido no Android"`

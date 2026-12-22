# Player do Android: áudio e legenda juntos, torrent mais rápido — desenho

Data: 2026-12-22 · Ramo: `player-torrent` (a partir do `main` 5d10ba8) · Aprovado pelo dono ("isso mesmo")

## Por quê

No celular, trocar de áudio e de legenda exige dois lugares diferentes: a legenda está num botão e o
áudio está escondido dentro da engrenagem do Media3. E o vídeo demora para começar quando vem de
torrent. O dono quer escolher áudio e legenda num lugar só e ver o vídeo começar mais rápido.

## Objetivos

1. **Painel "Áudio e legenda"**: um botão no player abre um painel lateral com duas colunas, Áudio e
   Legenda. Um toque troca a faixa e o vídeo continua tocando.
2. **Torrent mais rápido** no celular: menos tempo entre tocar em "Assistir" e a primeira imagem.
3. **Carregamento que explica o que está acontecendo**: a tela de carregamento mostra quantas pessoas
   estão conectadas e a velocidade.
4. **Medição**: o tempo até a primeira imagem é medido antes e depois, no celular simulado, com o
   mesmo torrent (Sintel).

## Fora do escopo

- Gestos (brilho, volume, arrastar para avançar), janelinha flutuante, decodificador de áudio por
  software, .apk por processador. Ficam para depois.
- O PC e o site não mudam.

## Anti-objetivos

- O painel não pode pausar nem reiniciar o vídeo ao trocar de faixa.
- O torrent mais rápido não pode gastar dados no fundo: a pausa depois de 10 min com o player no
  fundo continua, e fora do Wi-Fi a pergunta "Assistir com dados móveis?" continua.
- A opção "Preferir dublado em português" continua valendo: o painel só mostra e troca faixas, a
  escolha inicial segue a de hoje (`checkLanguages`).

## Painel "Áudio e legenda"

```
┌─────────── Áudio e legenda ───────────┐
│ Áudio               │ Legenda          │
│ ● Português (5.1)   │ ○ Desligada      │
│ ○ Japonês           │ ● Português      │
│                     │ ○ Inglês         │
│                     │ ○ Português (forçada) │
│ Velocidade: 0,5 0,75 [1] 1,25 1,5 2    │
└────────────────────────────────────────┘
```

- **Botão**: no topo do player, ao lado do título, com ícone e o texto "Áudio e legenda". Ele
  substitui o botão de legenda (CC) e a engrenagem do Media3.
- **Velocidade**: como a engrenagem sai, a velocidade vai para a última linha do painel. (Decisão
  minha: a engrenagem do Media3 não deixa tirar só o item de áudio, e sem ela a velocidade sumiria.)
- **Linhas de áudio**: o nome do idioma em português ("Português", "Japonês", "Inglês"; sem idioma:
  "Faixa 1", "Faixa 2"…). Depois vêm os canais entre parênteses ("estéreo", "5.1", "7.1") e o rótulo
  do arquivo, quando existe e diz algo além do idioma.
- **Faixas que o celular não toca**, por exemplo DTS em muitos aparelhos: aparecem apagadas, com
  "não toca neste celular", e não podem ser escolhidas.
- **Linhas de legenda**: primeiro "Desligada", depois cada legenda do vídeo e as que vêm dos add-ons.
  A legenda forçada (placas) leva "(forçada)".
- **Ao tocar numa linha**: a troca usa `TrackSelectionOverride` (áudio) ou desliga o tipo texto
  (legenda "Desligada"). O vídeo segue tocando. O painel continua aberto e mostra a nova escolha.
- **Ao fechar**: toque fora do painel, botão voltar ou depois de 8 s sem toque. O painel fecha sem
  sair do player.
- **Lembrar a escolha**: a troca vale para o vídeo atual. O próximo episódio começa pela regra de
  hoje: dublado se a opção estiver ligada, senão a legenda em português.

## Torrent mais rápido

Hoje (`LibtorrentEngine`), a sessão de torrent começa do zero a cada vez que o app abre: a pasta é
apagada e o que a rede ensinou (a lista de nós do DHT) se perde. As configurações são as de fábrica,
e só as 8 próximas peças recebem prazo.

1. **Lembrar a rede**:
   - **Ao fechar** (`destroy`): o estado da sessão (`saveState()`) é salvo em
     `filesDir/torrent-state.bin`.
   - **Ao abrir**: a sessão começa com ele (`SessionParams(bytes)`). Se o arquivo faltar ou estiver
     estragado, ela começa sem ele, como hoje.
   - **Durante o uso**: o estado também é salvo 2 min depois de um torrent começar, porque o app pode
     ser morto sem `destroy`.
   - **Nós de partida do DHT**: são definidos explicitamente (router.bittorrent.com:6881,
     dht.transmissionbt.com:6881, router.utorrent.com:6881, dht.libtorrent.org:25401).
2. **Ligar cedo**: o ajudante (`HelperRuntime.url`) já é ligado pela página; agora também é ligado
   quando o app abre (`MainActivity.onCreate`). Assim o DHT esquenta enquanto a pessoa escolhe o
   episódio. A ligação não pode atrasar a abertura da tela, por isso roda fora da thread principal.
3. **Servidores públicos em todo link**: todo magnet recebe uma lista fixa de trackers públicos
   conhecidos, sem repetir os que já tem. Ela vale também para links do RSS sem tracker, e para
   .torrent via `addTracker`. A lista:
   - udp://tracker.opentrackr.org:1337/announce
   - udp://open.stealth.si:80/announce
   - udp://tracker.torrent.eu.org:451/announce
   - udp://exodus.desync.com:6969/announce
   - udp://open.demonii.com:1337/announce
   - udp://explodie.org:6969/announce
4. **Configuração de quem assiste enquanto baixa**:
   - Valores (`StreamSettings`): `connections_limit` 200; `connection_speed` 50;
     `torrent_connect_boost` 30; `request_queue_time` 2; `max_out_request_queue` 1500;
     `whole_pieces_threshold` 5; `piece_timeout` 10; `request_timeout` 10; `peer_timeout` 60;
     `min_reconnect_time` 1; `strict_end_game_mode` false; `announce_to_all_trackers` true;
     `announce_to_all_tiers` true; `smooth_connects` false.
   - Os valores ficam numa função pura testável, que devolve pares (nome, valor). A aplicação na
     `SettingsPack` fica fina.
5. **O índice junto com o começo**: quando o arquivo é aberto (`open`), a primeira peça e 1 MB do
   fim recebem prazo curto. O .mp4 e o .mkv costumam guardar o índice no fim, e o player o busca
   logo depois de ler o começo; sem isso, o fim só começa a baixar depois que o começo chega.
6. **Peças à frente**: continuam 8 peças com prazo à frente do ponto que o player lê
   (`AHEAD_PIECES`). Medido no aparelho (Sintel, comparação alternada com o app anterior): pedir
   muitas peças urgentes de uma vez (8 MB do começo, ou até 64 peças pela velocidade, como este
   desenho previa antes) divide a internet e atrasa a primeira imagem.
7. **Player começa com menos carregado** (`DefaultLoadControl`): o buffer para começar é de 1,5 s;
   depois de travar, 3 s; o mínimo é 15 s e o máximo 60 s. (Decisão minha: vale para todo vídeo,
   porque o player é criado uma vez só; um endereço http(s) comum também começa mais cedo.)

## Carregamento que explica

Enquanto o cartão "Carregando o vídeo…" está na tela e o vídeo vem do ajudante, uma segunda linha é
atualizada a cada segundo a partir de `info(hash)`:
- **Sem informações do torrent ainda**: "Procurando pessoas que compartilham…".
- **Com metadados**: "12 pessoas conectadas · 2,1 MB/s" (velocidade com uma casa decimal; abaixo de
  1 MB/s, em KB/s).
- **0 pessoas depois de 30 s**: "Ninguém compartilhando este arquivo agora. Tente outra versão." A
  troca automática de versão continua como hoje.

## Medição

- **Com quê**: no emulador `vistream35`, abrir o mesmo magnet do Sintel pelo app, 3 vezes antes e 3
  vezes depois da mudança, com o app fechado e aberto de novo entre as vezes.
- **O que anotar**: um teste no aparelho (`TimeToFirstFrameTest`, só roda quando pedido) liga o
  ajudante, entrega o magnet só com o hash (como um link de RSS sem tracker) e anota o tempo até os
  metadados e até `onRenderedFirstFrame`, com o log `ViStream/tempo`.
- **Resultado**: a mediana, registrada no ledger e no relatório final.
- **Se piorar**: a mudança que piorou é revista antes de terminar.

## Formas consideradas

- **A — Ajustar o motor que já existe (escolhida):** lembrar a rede, trackers, configuração de
  streaming, prazos por velocidade, buffer menor do player. Mexe pouco, mede fácil e não muda nada
  fora do Android.
- **B — Começar a baixar a melhor versão assim que a página do episódio abre:** começaria mais rápido
  ainda, mas gasta dados sem a pessoa pedir e choca com a pergunta dos dados móveis. Fica fora.
- **C — Trocar a libtorrent por outro motor:** o mesmo motor roda no PC e foi testado no aparelho;
  trocar é caro e não ataca a causa (sessão fria e configuração de fábrica).

Para o painel, considerei personalizar a engrenagem do Media3: ela não deixa juntar áudio e
legenda numa tela só nem tirar itens. Por isso o painel é do app (layout próprio).

## O que fica para quem constrói

- Ícone do botão: vetor simples no estilo dos ícones do player.
- Animação do painel entrando da direita: curta e opcional.
- Os testes: unitários (JVM) para nomes das faixas, lista do painel, configuração, prazos e trackers;
  no aparelho, o painel troca o áudio de `dual.mkv` sem pausar.

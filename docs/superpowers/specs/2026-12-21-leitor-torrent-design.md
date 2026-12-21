# Leitor de torrent e magnet via XML, com player no app (design)

Data: 2026-12-21

## Intenção

O usuário pediu "um leitor de torrent e magnet via XML" e, perguntado, disse que quer
**assistir dentro do app**. Ele escolheu a abordagem do **ajudante local**: um programa pequeno
que roda no PC dele, baixa o torrent e entrega o vídeo ao player do AniRadar enquanto baixa.

Isso revoga, só para esta tela, o não-objetivo "tocar vídeos" do design de 2026-12-20.
O leitor é **genérico**: quem informa o feed XML, o `.torrent` ou o magnet é o usuário.

## Objetivos

- Nova página **Torrents** no menu.
- Ler um **feed XML** (RSS 2.0 ou Atom) por URL, por texto colado ou por arquivo `.xml`,
  e listar os itens: título, data, tamanho e, quando o feed informa, seeds e leechers.
  Filtro por texto. Feeds por URL podem ser salvos e reabertos com um clique.
- Aceitar também um **link magnet** colado e um **arquivo `.torrent`**.
- **▶ Assistir** em qualquer item: o ajudante começa a baixar e o vídeo toca no app, com
  barra de progresso, número de peers e velocidade. Dá para avançar o vídeo (seek).
- Quando o torrent tem vários arquivos de vídeo, o usuário escolhe qual tocar.
- Com o ajudante desligado, a página continua lendo feeds colados e oferece
  "Abrir no cliente de torrent" e "Copiar magnet", além de explicar como ligar o ajudante.

## Não-objetivos

- Fontes embutidas, busca em sites de torrent ou casar itens do feed com os animes da lista.
- Converter vídeo (ffmpeg). MKV em HEVC/x265 pode não tocar; legendas embutidas (ASS) não aparecem.
  O app avisa quando o navegador recusa o arquivo e oferece abrir no cliente de torrent.
- Biblioteca de downloads, fila, limite de velocidade ou guardar os arquivos depois de assistir.
- Funcionar no celular ou sem o ajudante.

## Anti-objetivos

- O ajudante aceitar comandos de qualquer site aberto no navegador.
- O ajudante ficar acessível para outras máquinas da rede.
- Arquivos baixados acumulando no disco sem o usuário saber.

## Restrições

- O app continua estático (GitHub Pages). O ajudante **não** entra no build nem no deploy.
- Node 22 ou mais novo (exigência do `webtorrent` 3; a máquina tem Node 26).
- BitTorrent envia pedaços para outros peers enquanto baixa. É do protocolo; a página diz isso.
- Nenhuma operação git: o usuário faz commit e push.

## Abordagens consideradas

1. **WebTorrent só no navegador**: sem instalar nada, mas só fala com peers WebRTC. A maioria
   dos torrents comuns fica sem peers. Descartada.
2. **Ajudante local em Node** (escolhida pelo usuário): toca qualquer torrent e reaproveita o app.
   Custo: só funciona no PC com o ajudante rodando.
3. **App de desktop (Electron)**: instalador único, mas refaz empacotamento, deploy e testes,
   e perde o celular para o resto do app. Descartada.

## Como funciona

```
Página Torrents ──HTTP──▶ ajudante (127.0.0.1:8787) ──BitTorrent──▶ peers
      ▲   <video src="…/stream/HASH/0">   │
      └────────── bytes do vídeo ◀────────┘
```

### Ajudante (`helper/`, Node + `webtorrent`)

Inicia com `npm run torrent`. Escuta **só em 127.0.0.1**, porta 8787 (`ANIRADAR_PORT` troca).

| Rota | Faz |
|------|-----|
| `GET /status` | diz que está vivo e a versão |
| `GET /feed?url=` | busca o XML do feed e devolve o texto (resolve o bloqueio de CORS). Só `http`/`https`, até 5 MB, 15 s |
| `POST /torrents` | corpo JSON `{ magnet }`, JSON `{ url }` (endereço de um `.torrent`, que o ajudante baixa com os mesmos limites de `/feed`, até 2 MB) ou bytes de um `.torrent`. Devolve `{ infoHash }` |
| `GET /torrents/:hash` | nome, progresso, peers, velocidades e lista de arquivos (índice, nome, tamanho, se é vídeo) |
| `GET /stream/:hash/:indice` | o arquivo, com suporte a `Range` (necessário para o seek) |
| `DELETE /torrents/:hash` | para e apaga os arquivos |

Regras:

- **Origem**: toda rota confere o cabeçalho `Host` (tem que ser `127.0.0.1:porta` ou
  `localhost:porta`) e, quando há `Origin`, ele precisa estar na lista permitida:
  `http://localhost:5173`, `http://localhost:4173`, os equivalentes em `127.0.0.1` e o que vier
  em `ANIRADAR_ORIGINS` (para o endereço do GitHub Pages). Fora disso, 403. Rotas que mudam
  estado (`POST`, `DELETE`) exigem `Origin` presente e permitido.
- **Um torrent por vez**: adicionar outro remove o anterior. Mantém o disco e a banda sob controle.
- **Arquivos** em `<pasta temporária do sistema>/aniradar-torrents`, apagada ao remover o torrent
  e ao encerrar o ajudante (Ctrl+C). Na partida, o ajudante limpa sobras de uma execução anterior.
- Ao tocar, o arquivo escolhido é priorizado e os demais não são baixados.
- **Parada automática**: a página consulta `GET /torrents/:hash` a cada 1 s enquanto o player está
  aberto. Se o ajudante passar **3 minutos** sem nenhuma consulta nem pedido de `/stream`, ele para
  e apaga o torrent. Sair da página Torrents ou apertar "Parar" manda o `DELETE` na hora. Assim
  nada fica baixando ou enviando com o app fechado. Não há retomada: reabrir a página começa do zero.
- **CORS**: responde ao preflight (`OPTIONS`) com `Access-Control-Allow-Origin` da origem permitida
  e `Access-Control-Allow-Private-Network: true`.

### App (`src/`)

- `lib/feed.ts`: XML → itens. Usa `DOMParser`. Para cada `<item>`/`<entry>` procura o magnet
  ou o `.torrent` em: `<enclosure url>`, `<link>`, e qualquer elemento cujo nome local seja
  `magnetURI`, `infoHash`, `seeders`, `leechers`, `size`/`contentLength` (cobre os namespaces
  comuns sem depender de um site específico). Item só com info hash vira magnet `urn:btih:`.
  XML inválido gera erro com mensagem clara.
- `lib/magnet.ts`: valida e decompõe um magnet (hash, nome, trackers); monta magnet a partir de hash.
- `lib/helper.ts`: cliente das rotas acima; endereço padrão `http://127.0.0.1:8787`.
- `lib/feeds.ts`: feeds salvos no `localStorage` (mesmo padrão de `lib/list.ts`).
- `pages/Torrents.tsx`: a página.
- `components/TorrentPlayer.tsx`: `<video controls>` apontando para `/stream/…`, com a barra de
  estado (progresso, peers, velocidade) atualizada a cada 1 s e o seletor de arquivo.
- Rota `/torrents` em `App.tsx` e item "Torrents" em `Nav.tsx`.

### A página

```
Torrents                                   ● Ajudante ligado
[ URL do feed, magnet ou XML colado…                 ] [Ler]
[Abrir arquivo .xml / .torrent]   Feeds salvos: (a) (b) (+ salvar)

┌───────────────────── player (aparece ao assistir) ────────────────────┐
│  vídeo                                                                │
│  42% · 18 peers · 2,1 MB/s          Arquivo: [ep01.mkv ▾]  [Parar]    │
└───────────────────────────────────────────────────────────────────────┘
O ajudante também envia pedaços do arquivo para outros peers enquanto baixa.

Filtrar: [________]
Título do item                    1,4 GB · 120 seeds · há 2 h   [▶ Assistir] [Copiar magnet]
…
```

O campo único decide pelo conteúdo: começa com `magnet:` → magnet; começa com `<` → XML colado;
senão → URL de feed. URL de feed é buscada pelo ajudante; se ele estiver desligado, o app tenta
direto e, se o site bloquear, pede para colar o XML.

### Onde isso é suportado

- **Caminho suportado e testado**: o app aberto em `localhost` (`npm run dev` ou `npm run preview`)
  no Chrome ou Edge, com o ajudante no mesmo PC.
- **GitHub Pages**: melhor esforço. Funciona se o endereço estiver em `ANIRADAR_ORIGINS` e o
  navegador permitir a página acessar a rede local (ele pode pedir permissão). Não faz parte da
  verificação; o README explica.

### Itens que só têm link de `.torrent`

O item guarda `magnet` **ou** `torrentUrl`. "Assistir" manda o que tiver para o ajudante.
O segundo botão vira "Copiar link do .torrent" quando não há magnet.

## Testes

- `feed.ts`: RSS com enclosure `.torrent`, RSS com magnet em `<link>`, item só com info hash,
  Atom, XML inválido, feed vazio.
- `magnet.ts`: hash hex e base32, magnet sem `btih`, montagem a partir de hash.
- Ajudante: parada automática por inatividade (com relógio falso), `{ url }` de `.torrent`, funções puras de `Range` (inteiro, parcial, aberto, inválido → 416) e de checagem de
  `Host`/`Origin`; rotas HTTP com um cliente de torrent falso (sem rede).
- `Torrents.tsx`: lê XML colado e lista; ajudante desligado mostra o aviso e os botões alternativos.
- Verificação manual no navegador com um torrent de vídeo livre (por exemplo, Sintel ou Big Buck Bunny).

## Decisões técnicas (minhas, como construtor)

- Ajudante em TypeScript, executado direto pelo Node (remoção de tipos nativa), sem etapa de build.
  Servidor com `node:http`, sem framework.
- `webtorrent` e `@types/node` como dependências de desenvolvimento: o build do site não as usa.
- Streaming com `file.createReadStream({ start, end })` por trás do nosso próprio tratamento de `Range`.
  A API exata do `webtorrent` 3 é conferida no pacote instalado antes de escrever o código.
- Um torrent por vez, pasta temporária, parada automática em 3 minutos e `localhost` como caminho
  suportado são escolhas minhas; o usuário pode pedir diferente.

## Deixado para o construtor

- Layout e textos exatos da página, dentro do visual atual.
- Lista de extensões consideradas vídeo e a mensagem quando o navegador não consegue tocar.
- README: como ligar o ajudante e como liberar o endereço do GitHub Pages em `ANIRADAR_ORIGINS`.

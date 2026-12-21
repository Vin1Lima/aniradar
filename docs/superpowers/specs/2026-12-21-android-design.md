# ViStream para Android: desenho

Aprovado por Vinicius em 21/12/2026 ("Pode seguir"), a partir da proposta abaixo.

## Para quê

Usar o ViStream no celular Android com a mesma conta do PC: catálogo, Minha lista, progresso,
add-ons e feeds sincronizados, e **assistir no próprio celular**, baixando o torrent pelo celular
(Wi-Fi ou 4G), como o app de desktop faz no PC.

## Metas

- Mesmas telas do ViStream (o código de `src/`), dentro de um app Android instalável por `.apk`.
- Login com a mesma conta, "Manter conectado", aceite dos termos e Minha conta, como no PC.
- **▶ Assistir** escolhe a melhor versão como no PC; o celular baixa o torrent e toca num player
  Android nativo, que toca MKV, troca legenda e áudio, mostra o próximo episódio e retoma de onde parou.
- Aviso antes de assistir no 4G; arquivos do torrent apagados ao fechar o vídeo.
- Atualização igual ao PC: ao abrir, procura versão nova na release do GitHub e pergunta
  "Atualizar agora?"; aceitando, baixa o `.apk` e abre o instalador do Android.
- O `.apk` sai na mesma release do GitHub que o instalador do Windows, pela mesma tag.

## Não metas

- Play Store (apps de torrent costumam ser barrados; o caminho é instalar o `.apk`).
- iPhone.
- Add-on da Erai-raws embutido (ele roda no processo do app de desktop); no celular ficam os
  add-ons e feeds da conta.
- Controle por TV/Chromecast, download para ver offline.

## Anti-metas (falha mesmo que funcione)

- O app de desktop ou o site mudarem de comportamento por causa do Android.
- Gastar o 4G sem a pessoa saber, ou encher a memória do celular com vídeos esquecidos.
- Uma atualização que não instala por trocar a assinatura do app.

## Restrições

- Este PC não tem Java nem as ferramentas do Android; o `.apk` final é gerado no GitHub Actions.
- O `.apk` de cada versão precisa da **mesma chave de assinatura**, senão o Android recusa a
  atualização. A chave fica num segredo do repositório no GitHub, criado pelo dono; nunca no git.
- Os valores públicos do Supabase entram no app como no desktop; nenhuma chave secreta.
- Nenhuma operação git sem o pedido do dono.

## Abordagens consideradas

1. **App nativo com as telas do ViStream (Capacitor) e um "ajudante" nativo no celular** —
   escolhida. As telas são o mesmo código do site, empacotado num app Android. O app oferece,
   dentro do celular, os mesmos endereços que o ajudante de torrent do PC (`/status`, `/feed`,
   `/torrents`, `/torrents/:hash`, `/stream/:hash/:index`), feitos em Kotlin com a libtorrent
   (libtorrent4j). Assim o código das telas que já fala com o ajudante funciona sem mudar. O player
   é o Media3 (ExoPlayer) numa tela nativa, chamado pela mesma ponte que hoje chama o mpv.
2. **Site no celular (PWA) sem tocar torrent** — descartada: não assiste no celular, que é a meta.
3. **Rodar o ajudante em Node.js dentro do app (nodejs-mobile)** — descartada: o WebTorrent depende
   de módulos nativos que não compilam bem no Android, e o projeto é pouco mantido.

## Como funciona (decidido)

- **Empacotamento:** Capacitor, pasta `android/`, build do Vite num modo `android`. Página no
  esquema `https://localhost` do Capacitor; HashRouter continua.
- **Ponte:** um plugin Capacitor expõe `window.aniradar` com `desktop: false`-equivalente para o
  Android (`platform: 'android'`), `helperUrl` do ajudante nativo, `mpv` (prepare, play, stop,
  show, onEvent) ligado ao player nativo e `updates` (state, check, download, install, onState).
  O código das telas passa a perguntar "tem player nativo?" em vez de "é desktop?".
- **Ajudante nativo:** serviço em primeiro plano (notificação "ViStream baixando…" enquanto um
  vídeo toca), servidor HTTP em `127.0.0.1` numa porta livre, só aceita pedidos do próprio app.
  Download sequencial com prioridade nas peças do trecho que o player pede. Remove o torrent e
  apaga os arquivos ao fechar o vídeo e ao fechar o app.
- **Feeds RSS:** a rota `/feed` do ajudante nativo baixa o feed (sem CORS), como no PC.
- **Player nativo (Media3):** tela cheia em paisagem; tocar/pausar, barra de tempo, ±10 s,
  legenda e áudio (faixas do arquivo), velocidade, "Próximo episódio" com o cartão de fim igual
  ao do PC, e "Procurando a melhor versão…" enquanto o app troca de versão. Manda a posição para
  as telas a cada 15 s e ao fechar (a retomada e a sincronização já existentes cuidam do resto).
- **4G:** antes de começar um vídeo fora do Wi-Fi, pergunta "Assistir pelos dados móveis?"
  (com "Lembrar"); a escolha fica no celular.
- **Atualização:** o app consulta a release mais recente do GitHub, acha o `ViStream-<versão>.apk`,
  compara com a versão instalada e mostra o mesmo aviso do PC. Aceitando, baixa com andamento e
  abre o instalador do Android (permissão "instalar apps desconhecidos" pedida na primeira vez).
- **Release:** `release.yml` ganha um job Android (Java e SDK do próprio runner do GitHub) que
  gera o `.apk` assinado; um job final cria **uma** release com o instalador do Windows, o
  `latest.yml` e o `.apk`.
- **Versão:** a mesma `version` do `package.json` vira o `versionName`, e um `versionCode`
  calculado dela (ex.: 0.5.0 → 500).

## Deixado para quem constrói

- Layout das telas no celular onde o site ainda não estiver bom em tela pequena.
- Ícone e tela de abertura do app a partir da marca atual (lâmpada amarela, "ViStream").
- Detalhes do servidor HTTP nativo (NanoHTTPD ou equivalente) e da prioridade de peças.

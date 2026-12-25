# ViStream

<p>
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.10.4/ViStream-Setup-0.10.4.exe"><img src="docs/botoes/windows.svg" width="260" height="72" alt="Baixar para Windows"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.10.4/ViStream-0.10.4.apk"><img src="docs/botoes/android.svg" width="260" height="72" alt="Baixar para Android"></a>
  &nbsp;
  <a href="https://github.com/Vin1Lima/aniradar/releases/download/v0.10.4/ViStream-TV-0.10.4.wgt"><img src="docs/botoes/tv.svg" width="260" height="72" alt="Baixar para Smart TV Samsung"></a>
</p>

Na TV, o arquivo precisa ser instalado pelo celular ou pelo PC: veja o [passo a passo](#app-para-tv-samsung).

Animes, filmes e séries num lugar só, sem anúncios. Acompanhe os animes que você está vendo, veja
quando sai o próximo episódio, navegue pelos filmes e séries em alta e assista: o app escolhe
sozinho a melhor versão de cada vídeo (antes se chamava AniRadar).

- **Início**: destaque da temporada, *Continuar assistindo* (com botão +1), *Sai esta semana*, os animes da temporada e os filmes e séries em alta.
- **Filmes** e **Séries**: o catálogo do [Cinemeta](https://v3-cinemeta.strem.io/manifest.json) (dados do IMDb), com busca, gênero e ordem (populares ou mais bem avaliados).
- **Página do filme ou da série**: logo, nota do IMDb, sinopse, elenco, trailer, temporadas com a lista de episódios e o botão **▶ Assistir**.
- **Página do anime**: nota e link do MyAnimeList, lista de episódios (títulos, datas, miniaturas e link oficial de cada episódio quando existe; vem do MyAnimeList, ou do Kitsu, ou do AniList, na primeira fonte que responder), sinopse, nota, estúdio, contagem para o próximo episódio, links oficiais de onde assistir e controles da sua lista.
- **Minha lista**: animes, filmes e séries, em Assistindo, Planejo assistir, Completo, Pausado e Larguei, com filtro por tipo. Séries contam episódios vistos (sem os especiais); filmes só marcam como visto.
- **Animes**: todo o acervo de anime (via AniList, o mesmo do MyAnimeList), com busca, gênero, formato, situação, ano e ordem, carregando 30 por vez.
- **Calendário**: os episódios da semana dos animes que você acompanha.
- **Torrents**: lê um feed XML (RSS/Atom), um link magnet ou um arquivo `.torrent` que você informar e toca o vídeo no app, com a ajuda de um programa local (veja abaixo).

A lista fica salva na sua conta (com login, guardada no Supabase) e numa cópia no aparelho, então você
encontra tudo no PC, no celular e no site (veja [Contas](#contas)). Não há publicidade nem cookies de
rastreamento.
Também dá para instalar como aplicativo (PWA) no PC e no celular.

## Rodando

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # roda os testes
npm run build    # gera a versão final em dist/
```

## App para Windows

O ViStream também é um programa de computador: o ajudante de torrent roda por dentro (sem
`npm run torrent`) e os vídeos tocam no player do próprio ViStream.

### Player

O vídeo é desenhado pelo [mpv](https://mpv.io) (que lê qualquer MKV, com aceleração de vídeo) dentro
da janela do player, e os controles do ViStream ficam por cima: barra de tempo com os trechos já
baixados, volume, áudio, legendas (com atraso ajustável), velocidade, tela cheia e os botões da
janela. Enquanto carrega, mostra peers e velocidade do torrent.

- O player abre assim que a versão é escolhida e, na troca automática de versão, continua aberto
  mostrando o aviso.
- Em episódios de anime e de série, o player oferece o **próximo episódio** (só se ele já saiu; nas
  séries passa para a temporada seguinte): botão nos controles, aviso nos últimos 40 s e, no fim,
  uma contagem de 10 s que começa o próximo sozinho (dá para cancelar). O app procura e escolhe a
  melhor versão do próximo do mesmo jeito que no ▶ Assistir.
- Fechar o player volta ao app e para o torrent. Na próxima vez o vídeo continua de onde parou
  (com um botão para começar do início).
- Atalhos: espaço ou K pausa, ← → (ou J L) voltam e avançam 10 s (com Shift, 60 s), ↑ ↓ volume,
  M tira o som, F ou dois cliques põem em tela cheia, Esc sai da tela cheia, Shift+N vai para o
  próximo episódio, Backspace volta ao app.

Para o vídeo começar rápido, o motor de torrent soma trackers públicos aos do add-on, abre até 120
conexões e pede primeiro o começo e o fim do arquivo (onde ficam o cabeçalho e o índice do MKV/MP4).
O mpv guarda até 512 MB à frente e, quando trava por falta de dados, só volta com alguns segundos
guardados.

1. Instale o mpv (uma vez): `winget install shinchiro.mpv`
2. Rode o app sem instalar: `npm run app`
3. Ou gere o instalador: `npm run dist` → `release/ViStream-Setup-<versão>.exe`

A lista, os add-ons e os feeds continuam na pasta de dados da época do AniRadar
(`%APPDATA%\aniradar`), então nada se perde com a troca de nome.

### Contas

Com o Supabase configurado, o ViStream (app e site) pede login: qualquer pessoa cria a conta com
nome, e-mail e senha. Cada conta tem a sua lista, o ponto onde cada vídeo parou, os seus add-ons e
os seus feeds, e encontra tudo em qualquer computador. O app guarda uma cópia local, envia as
mudanças ao Supabase (2 s depois da última; a posição do vídeo a cada 15 s), baixa de novo quando a
janela volta ao foco e, sem internet, guarda as mudanças até a conexão voltar. Entre dois
computadores vale a edição mais recente.

- **Conta nova** recebe uma cópia dos add-ons e feeds do dono. Ficam de fora chaves de serviço pago
  (Real-Debrid e afins), add-ons com configuração que não dá para ler, feeds com token pessoal e a
  Erai-raws (que já é embutida). Contas antigas têm o botão **Usar os add-ons padrão** na página
  Torrents.
- **Dados de antes das contas:** ao entrar, o app pergunta se leva a lista e o progresso daquele
  computador (ou do site) para a conta; **Agora não** guarda tudo à parte e pergunta no próximo login.
- **Sair** envia o que falta e apaga a cópia local, para a próxima pessoa no computador não ver nada.
- **Esqueci a senha** manda um link por e-mail; ele abre o ViStream no site, onde a pessoa escolhe a
  senha nova.
- **LGPD:** o cadastro só sai com a caixa de aceite marcada (Termos de uso, Política de privacidade e
  18 anos ou mais); a conta guarda a versão e a hora do aceite. Contas sem o aceite da versão atual
  aceitam antes de abrir o app. A Política e os Termos abrem sem login em `#/privacidade` e
  `#/termos`. Em **Minha conta** (clique no nome, no menu) a pessoa troca o nome e o e-mail, baixa
  todos os dados num arquivo e exclui a conta (função `delete_my_account` no banco). O responsável
  pelos dados e o e-mail de contato ficam em `src/lib/legal.ts`; ao mudar os textos de forma
  importante, troque `TERMS_VERSION` ali para todo mundo aceitar de novo.

Configuração (uma vez):

1. `.env.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (modelo em
   `.env.example`; só valores públicos). Sem eles o app funciona como antes, sem contas. O site do
   GitHub Pages recebe os mesmos valores pelo `.github/workflows/deploy.yml`.
2. Banco: `npx supabase db push --remote` aplica `supabase/migrations/` (tabelas, regras de acesso
   e a cópia do padrão para contas novas).
3. Crie a sua conta pelo app e marque-se como dono no editor SQL do Supabase:
   `insert into public.owners (user_id) select id from auth.users where email = '<seu e-mail>';`
   No próximo login o padrão passa a ser os seus add-ons e feeds.
4. A confirmação de e-mail está desligada (`supabase/config.jsonc`): o envio de e-mails do Supabase
   gratuito é de poucos por hora. Com um servidor de e-mail (SMTP) configurado no Supabase dá para
   religar e usar o modelo em português de `supabase/templates/recovery.html`.

### Atualizações

O app instalado procura versões novas nas releases do GitHub sempre que abre (e a cada 4 horas). Se
houver uma, aparece no canto da tela, em qualquer página, o aviso **ViStream X disponível** com
**Atualizar agora** e **Agora não**. Aceitando, o app baixa a versão nova, mostra o andamento e
reinicia sozinho nela; **Agora não** pergunta de novo na próxima abertura. Em **Minha conta** aparecem
a versão instalada e o botão **Procurar atualização**.

Para publicar uma versão:

1. Troque `"version"` no `package.json` (por exemplo, de `0.2.0` para `0.2.1`) e faça o commit.
2. Crie e envie a tag igual à versão: `git tag v0.2.1` e `git push origin v0.2.1`.
3. O GitHub Actions (`.github/workflows/release.yml`) testa, gera o instalador do Windows e o
   `.apk` do Android e publica os dois numa release só. Os apps instalados pegam a versão nova sozinhos.

A primeira versão com atualização automática precisa ser instalada uma vez à mão; dali em diante, não.
O instalador não é assinado: o Windows pode mostrar o aviso do SmartScreen na instalação manual.

**Manter conectado:** na tela de entrada, vem marcado e o app abre já logado. Desmarcado, a sessão
some ao fechar o app e, na próxima abertura, a cópia local da conta é apagada (menos mudanças que
ainda não foram enviadas).

### Add-ons do Stremio

Na página **Torrents**, em "Add-ons do Stremio", cole o endereço do `manifest.json` de um add-on de
torrents (por exemplo o do Torrentio, com a sua configuração). Animes são buscados pelo número no
Kitsu, filmes e séries pelo número no IMDb. Na página de um filme ou série sem add-on que ache esse
tipo de vídeo, o app oferece adicionar o Torrentio com as fontes padrão num clique.

**▶ Assistir** junta as versões de todos os add-ons (e, nos animes, do seu feed RSS padrão), dá uma
nota a cada uma (seeds, português, resolução, tamanho, formato) e toca a melhor. Versões que vêm com
outro nome (add-ons de anime às vezes devolvem qualquer coisa para um filme) são descartadas. Se a
escolhida não começar a tocar (download parado por 45 s antes de começar, ou 2,5 min sem começar),
o app passa sozinho para a próxima. **Versões** mostra a lista com a nota e o motivo de cada uma.

**Preferir dublado em português** (página **Conta**, salva na conta): o app põe na frente a versão
dublada, ou com dois áudios em que um é português, desde que tenha seeds e não seja enorme; o player
do PC e o do Android começam no áudio em português e não ligam a legenda em português junto. Sem
versão dublada, **Versões** avisa e o app toca a melhor legendada (anime dublado em português é raro
nos torrents; a Erai-raws só tem legendado).

## App para Android

As mesmas telas, empacotadas com o [Capacitor](https://capacitorjs.com/) (pasta `android/`), com a
mesma conta. O celular baixa o torrent ele mesmo (libtorrent, sem precisar do PC) e toca num player
nativo (Media3): tela cheia deitada, ±10 s, **Próximo episódio** e o cartão de fim com contagem,
como no PC. O botão **Áudio e legenda**, no alto do player, abre um painel com as duas listas lado a
lado e a velocidade embaixo; um toque troca a faixa sem parar o vídeo, e a escolha vale só para o
vídeo atual. Enquanto carrega, o player mostra quantas pessoas estão compartilhando o arquivo e a
velocidade. O torrent guarda o que aprendeu da rede entre uma abertura e outra, liga junto com o app
e pede primeiro o começo do vídeo e o índice no fim do arquivo, para a imagem aparecer antes. Fora do Wi-Fi o app pergunta
antes de usar os dados móveis, e nada baixa antes da resposta. O download continua com a tela
apagada (aparece a notificação "ViStream baixando…", se você permitir notificações no primeiro
vídeo); com o player 10 minutos em segundo plano, o torrent pausa até você voltar. Ao fechar o
vídeo ou o app, o torrent é removido e os arquivos apagados.

Instalação: na release do GitHub, abra o `ViStream-<versão>.apk` no celular e permita instalar apps
dessa origem. Dali em diante, o app avisa das versões novas como no PC; o Android pede para confirmar
a instalação.

**Fontes em português:** na aba **Torrents**, toque em **Adicionar** nas que quiser (Anime Fire, DattebayoBR, AnimesFHD
e outras). O próprio ViStream lê esses sites, no PC, no celular e na TV (ver `src/lib/fontes/`).

**Extensões do Aniyomi (desligadas por enquanto, `EXTENSIONS_ON` em `src/lib/addons.ts`):** ligadas, o app do celular instala o **ViStream Extensões**
(pasta `ajudante/`, Android 8.1 ou mais novo) e mostra as extensões do Aniyomi em português do repositório
[Yūzōnō](https://github.com/yuzono/anime-repo), para instalar, atualizar e remover. Elas são código de outras
pessoas: por isso rodam nesse aplicativo à parte, que não tem acesso à conta nem aos dados do ViStream e só aceita
arquivos com a assinatura do repositório. O que elas acham entra em **▶ Assistir** com os add-ons. Mudou algo em
`ajudante/`? Aumente o número em `ajudante/versao.txt`, senão a publicação falha.

Limites: vídeo ou som num formato que o celular não decodifica (comum: HEVC 10 bits em aparelhos
simples, som DTS) mostra "Este celular não consegue tocar o formato deste vídeo" ou "… o som deste
vídeo"; sem começar a tocar, o app passa sozinho para outra versão, como num torrent travado.

Para gerar no PC (precisa do JDK 21 e do Android SDK, com `ANDROID_HOME` e `JAVA_HOME`):

```bash
npm run build:android    # telas no modo android + cópia para android/
npm run apk:debug        # android/app/build/outputs/apk/debug/app-debug.apk
```

**Assinatura:** a chave do app fica fora do repositório, em `C:\Users\vinic\Android`
(`vistream-release.jks` e o arquivo de senhas). No GitHub ela entra pelos segredos
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`
(Settings → Secrets and variables → Actions). Sem os segredos a publicação falha em vez de sair um
`.apk` sem assinatura. Guarde uma cópia da chave: sem ela o celular não aceita atualizar o app.

## App para TV Samsung

Um aplicativo só para as Smart TVs Samsung de **2017 em diante**, todo pelo controle remoto e com a mesma conta,
lista e ponto em que você parou. De 2019 em diante o torrent deve rodar dentro da própria TV, sem o PC ligado; em
2017 e 2018 a Samsung só libera isso para parceiros, e o app toca apenas vídeos diretos. O vídeo usa o player da
Samsung, com troca de áudio e legendas, *Pular abertura* e *Próximo episódio*.

> Testado numa TU8000 (2020, Tizen 5.5). Nos outros anos, só no navegador do PC, imitando o que as TVs antigas não têm.

**Baixar:** [ViStream-TV-0.10.4.wgt](https://github.com/Vin1Lima/aniradar/releases/download/v0.10.4/ViStream-TV-0.10.4.wgt)

### Instalar pelo celular Android

Usa o [EasyTizen](https://github.com/volnalabs/EasyTizen), um programa de terceiros, de código aberto e ainda pouco usado.
O celular e a TV precisam estar na mesma rede.

1. No celular, baixe o `.wgt` acima e instale o EasyTizen. Ele mostra o IP do celular.
2. Na TV: **Apps**, digite `12345` no controle, ligue o **Developer mode**, ponha o IP **do celular** e reinicie a TV
   segurando o botão de ligar.
3. No EasyTizen, conecte na TV, escolha o `.wgt`, crie o certificado e toque em **Install on TV**. Só as TVs de 2023 em
   diante pedem uma conta Samsung. Guarde o certificado: é com ele que uma versão nova entra por cima da antiga.

### Instalar pelo PC

Gerar o pacote: `npm run build:tv` → `release/ViStream-TV-<versão>.wgt`. Para ver no PC com setas, Enter e Esc:
`npm run tv:pc` e abra `http://localhost:8788` (com `/?velho`, imita uma TV de 2017; com `/?2020`, uma de 2020).

A TV só aceita um pacote assinado:

1. Na TV: **Apps**, digite `12345` no controle, ligue o **Developer mode**, ponha o IP do PC e reinicie a TV.
2. No PC: instale o [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)
   com as extensões de TV e de certificado, e conecte a TV no **Device Manager**.
3. No **Certificate Manager**, crie um certificado **Samsung** (TV) entrando com a sua conta e incluindo o DUID da TV.
4. Assine e instale (troque o nome do certificado e da TV; `sdb devices` mostra o da TV):

```bash
tizen package -t wgt -s MeuCertificado -- release/ViStream-TV-0.10.4.wgt
tizen install -n ViStream-TV-0.10.4.wgt -t NOME-DA-TV -- release
```

O app fica fora da loja da Samsung. Ao abrir, ele procura versão nova das telas no site do ViStream, pergunta e se
atualiza sozinho; se a nova não abrir, volta para a anterior. Só quando muda o serviço de torrent ou o `config.xml`
é preciso instalar o pacote novo, por cima do antigo, e o app avisa. Versões com som DTS ou TrueHD vão
para o fim da fila, porque as TVs Samsung não tocam.

## Assistir torrents (ajudante local)

Um navegador não fala o protocolo BitTorrent. Para tocar o vídeo, a página **Torrents** conversa com um
programa pequeno que roda no seu PC:

```bash
npm run torrent   # deixe esta janela aberta; Ctrl+C encerra
npm run dev       # em outra janela; abra http://localhost:5173 e vá em Torrents
```

- O app não traz nenhuma fonte: você cola o endereço de um feed, um magnet, o XML, ou abre um `.torrent`.
  Num feed aberto por endereço, **★ Abrir sempre este feed** faz ele carregar sozinho ao entrar na página
  (fica salvo na sua conta ou, sem conta, só no seu navegador).
- O ajudante só escuta em `127.0.0.1:8787` e só aceita pedidos do app aberto em `localhost`
  (portas 5173 e 4173). Para usar com a versão publicada, informe o endereço dela:
  `ANIRADAR_ORIGINS=https://usuario.github.io npm run torrent` (no PowerShell:
  `$env:ANIRADAR_ORIGINS='https://usuario.github.io'; npm run torrent`). O navegador pode pedir
  permissão para a página acessar a rede local. `ANIRADAR_PORT` troca a porta.
- **Enquanto baixa, ele também envia pedaços do arquivo para outros peers**, como todo cliente de torrent.
- Toca um torrent por vez. Os arquivos ficam numa pasta temporária e são apagados ao parar, ao sair
  da página, depois de 3 minutos sem a página aberta e ao encerrar o ajudante.
- O player é o do navegador: MP4, WebM e a maior parte dos MKV em H.264 tocam. MKV em HEVC (x265) pode
  não tocar e legendas embutidas não aparecem; nesses casos use "Abrir no cliente de torrent".
- Com o ajudante desligado, a página ainda lê feeds colados e abre os itens no seu cliente de torrent.

## Publicando no GitHub Pages

1. Rode `npm run build`.
2. Publique o conteúdo da pasta `dist/` (por exemplo, com a GitHub Action oficial
   "Deploy static content to Pages" apontando para `dist`, ou com o pacote `gh-pages`).

O app usa rotas com `#` (HashRouter) e caminhos relativos, então funciona em qualquer subpasta.

## Créditos

Filmes e séries pelo [Cinemeta](https://www.stremio.com) do Stremio (dados do IMDb). Animes pelo [AniList](https://anilist.co) e, para episódios e notas do MyAnimeList, pela API pública [Jikan](https://jikan.moe), e episódios também do [Kitsu](https://kitsu.app). Este projeto não tem ligação com nenhum serviço de streaming.

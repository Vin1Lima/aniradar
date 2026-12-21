# AniRadar

Rastreador de animes sem anúncios. Acompanhe o que você está assistindo, veja quando sai o
próximo episódio e descubra **onde assistir legalmente** (Crunchyroll, Netflix, Prime e outros).

- **Início**: destaque da temporada, *Continuar assistindo* (com botão +1), *Sai esta semana* e a temporada atual.
- **Página do anime**: nota e link do MyAnimeList, lista de episódios (títulos, datas, miniaturas e link oficial de cada episódio quando existe; vem do MyAnimeList, ou do Kitsu, ou do AniList, na primeira fonte que responder), sinopse, nota, estúdio, contagem para o próximo episódio, links oficiais de onde assistir e controles da sua lista.
- **Minha lista**: Assistindo, Planejo assistir, Completo, Pausado e Larguei.
- **Catálogo**: todo o acervo de anime (via AniList, o mesmo do MyAnimeList), com busca, gênero, formato, situação, ano e ordem, carregando 30 por vez.
- **Calendário**: os episódios da semana dos animes que você acompanha.
- **Torrents**: lê um feed XML (RSS/Atom), um link magnet ou um arquivo `.torrent` que você informar e toca o vídeo no app, com a ajuda de um programa local (veja abaixo).

A lista fica salva no próprio navegador (`localStorage`). Não há conta, servidor nem rastreamento.
Também dá para instalar como aplicativo (PWA) no PC e no celular.

## Rodando

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # roda os testes
npm run build    # gera a versão final em dist/
```

## Assistir torrents (ajudante local)

Um navegador não fala o protocolo BitTorrent. Para tocar o vídeo, a página **Torrents** conversa com um
programa pequeno que roda no seu PC:

```bash
npm run torrent   # deixe esta janela aberta; Ctrl+C encerra
npm run dev       # em outra janela; abra http://localhost:5173 e vá em Torrents
```

- O app não traz nenhuma fonte: você cola o endereço de um feed, um magnet, o XML, ou abre um `.torrent`.
  Num feed aberto por endereço, **★ Abrir sempre este feed** faz ele carregar sozinho ao entrar na página
  (fica salvo só no seu navegador).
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

Dados fornecidos por [AniList](https://anilist.co) e, para episódios e notas do MyAnimeList, pela API pública [Jikan](https://jikan.moe), e episódios também do [Kitsu](https://kitsu.app). Este projeto não tem ligação com nenhum serviço de streaming.

# Player de trailers e episódios oficiais (design)

Data: 2026-12-21

## Intenção

O usuário quer assistir dentro do app. Fontes piratas ficam fora. Só vídeos que o dono permite
incorporar: o trailer oficial (AniList `trailer`) e playlists oficiais de episódios no YouTube
(links `STREAMING` do AniList, por exemplo Muse Asia e Ani-One).

## O que muda

- **Página do anime**: nova seção **Assistir** acima de "Onde assistir", com um player embutido
  e botões para trocar a fonte: "Trailer" e "Episódios (YouTube · idioma)" para cada playlist
  oficial. Embaixo do player, um link "Abrir no YouTube ↗" e o aviso
  "Alguns vídeos oficiais são bloqueados no Brasil." A seção some quando não há vídeo.
- **Tela inicial**: o destaque ganha o botão **▶ Trailer**, que abre o player numa janela
  por cima da tela. Fecha com Esc, com o botão × ou clicando fora.
- Links de canal (`/@canal`, `/c/`, `/channel/`) não podem ser incorporados. Continuam só
  como botões em "Onde assistir", que segue abrindo o serviço oficial.

## Regras

- Embeds pelo domínio `youtube-nocookie.com`. Playlist: `/embed/videoseries?list=ID`.
  Vídeo: `/embed/ID`. Trailer do Dailymotion: `https://www.dailymotion.com/embed/video/ID`.
- O iframe usa `referrerPolicy="strict-origin-when-cross-origin"`, porque o YouTube recusa embed sem referrer.
- Sem autoplay na página do anime. Na janela do trailer, tocar ao abrir é aceitável, porque foi um clique.
- Embeds duplicados são mostrados uma vez só.

## Abordagens

1. **Iframes oficiais do YouTube** (escolhida): sem chave de API, legal, simples.
2. YouTube Data API para buscar episódios nos canais: precisa de chave do usuário e quota. Descartada.
3. `streamingEpisodes` do AniList: são só links da Crunchyroll, que não pode ser incorporada. Descartada.

## Nenhuma operação git

O usuário faz commit e push. A memória do projeto diz para não mexer no git.

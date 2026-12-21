# Catálogo completo, episódios do MAL e feed automático (design)

Data: 2026-12-21

## Intenção

O usuário quer navegar todo o catálogo de anime, ver a lista de episódios de cada anime e ter
o feed de torrents abrindo sozinho. Ele escolheu:

- **Catálogo pelo AniList**, que cobre o mesmo acervo do MyAnimeList e guarda o número do MAL
  de cada anime.
- **Episódios pelo Jikan** (API pública do MAL) quando ele responder.

Na data deste design, `api.jikan.moe` não respondia da rede do usuário, enquanto o AniList respondia.

Fica fora: um feed de torrent fixo no código e ligar animes do catálogo a torrents.
O leitor de torrents continua genérico, com o feed informado pelo usuário.

## Objetivos

1. **Catálogo** (a página "Buscar" vira "Catálogo", rota `/catalogo`; `/buscar` redireciona):
   - Filtros: busca por nome, gênero, ano, formato (TV, Filme, OVA, ONA, Especial, TV curta),
     situação (Em exibição, Finalizado, Ainda não lançado) e ordem (Popularidade, Nota,
     Mais recentes, Título).
   - 30 por vez, com **Carregar mais** até acabar (`pageInfo.hasNextPage`). Mostra o total
     encontrado. Filtros ficam na URL, para voltar do anime sem perder a posição na busca.
2. **Página do anime**:
   - Link **Ver no MyAnimeList** quando houver `idMal`.
   - **Nota no MAL** (nota, ranking e membros), vinda do Jikan, quando ele responder.
   - Nova seção **Episódios**: número, título, título em japonês (romaji), data de exibição
     e etiquetas Filler/Recap. São 100 por página no Jikan, com **Carregar mais**.
   - **Se o Jikan não responder**: a seção mostra o total de episódios e o próximo a sair
     (dados do AniList), mais a frase "A lista de episódios vem do MyAnimeList, que não
     respondeu agora." e o botão **Tentar de novo**. Anime sem `idMal` mostra só os dados do AniList.
3. **Feed automático** (página Torrents):
   - Num feed aberto por endereço, botão **Abrir sempre este feed**. O feed marcado carrega
     sozinho ao entrar na página e aparece com ★ nos feeds salvos.
   - Botão **Não abrir mais sozinho** para desmarcar. Fica no `localStorage`, nunca no código.

## Não-objetivos

- Baixar o catálogo inteiro de uma vez ou guardar o catálogo offline.
- API oficial do MAL (exige Client ID, não aceita pedidos do navegador e não tem lista de episódios).
- Login no MAL e sincronização da lista.

## Anti-objetivos

- Fonte de torrent embutida ou casamento automático entre anime e torrent.
- A página do anime ficar travada ou com erro por causa do Jikan: ele é sempre um extra.

## Restrições

- Jikan: cerca de 3 pedidos/s e 60/min. Os pedidos vão em fila, com pelo menos 400 ms entre eles.
  Tempo limite de 8 s, cache em memória de 10 min e 429 tratado como "não respondeu".
- AniList: limite de cerca de 30 pedidos/min; mantém o cache atual de 5 min.
- Nenhuma operação git: o usuário faz commit e push.

## Abordagens consideradas

1. **AniList para o catálogo, Jikan só para episódios e nota do MAL** (escolhida): funciona hoje
   e melhora sozinho quando o Jikan responder.
2. Tudo pelo Jikan: não dá para verificar, e a página fica vazia se o bloqueio for da rede.
3. API oficial do MAL pelo ajudante local: exige Client ID e o ajudante ligado, e não tem episódios.

## Decisões técnicas (minhas, como construtor)

- `src/api/jikan.ts`: `getMalAnime(idMal)` e `getMalEpisodes(idMal, page)`, com erro próprio
  `JikanError` e a fila de pedidos.
- `src/api/anilist.ts`: `idMal` em `MEDIA_FIELDS`. `browseAnime(filtros, page)` devolve
  `{ media, hasNextPage, total }`; `searchAnime` passa a usá-la.
- `src/pages/Catalog.tsx` substitui `Search.tsx`; no menu, "Buscar" vira "Catálogo".
- `src/components/EpisodeList.tsx` para a seção de episódios.
- Feed padrão: chave `aniradar:feeds:default:v1` em `lib/feeds.ts`.
- Testes com `fetch` simulado para AniList e Jikan, incluindo o caso do Jikan fora do ar.

## Deixado para o construtor

- Layout exato da lista de episódios e dos filtros, dentro do visual atual.
- Textos das etiquetas e formato de data (pt-BR).

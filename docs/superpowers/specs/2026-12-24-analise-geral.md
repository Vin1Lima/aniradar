# Análise geral do ViStream (PC, celular e TV) — 24/12/2026

Feita na versão 0.10.1 mais os commits `87aa42e` e `f2346f9`. Três revisores leram o código (telas
compartilhadas, Android, PC + TV); as telas foram fotografadas no Android simulado, no navegador do PC
(1366 px) e na prévia da TV (1920 × 1080).

Como ler cada item: **[tela]** visto na tela ou nos registros; **[código]** conferido lendo o código,
sem rodar; **[provável]** veio do revisor e não foi conferido; **[não reproduzi]** testado e não aconteceu.

## Já corrigido nesta rodada

- Android recusava links https que levam a http: 11 de 17 links bons medidos eram tratados como quebrados
  (`player/Loading.kt`). [tela]
- Torrent: a lista de arquivos é consultada a cada 250 ms até chegar (`DesktopPlayer.tsx`). [teste]
- Vídeo direto que não mostra imagem em 60 s passa para a próxima versão (`DesktopPlayer.tsx`). [teste]
- PC: a janela do player apagava a cópia local da conta de quem entrou sem "Manter conectado"
  (`AccountProvider.tsx`). [teste]

## 1. Corrigir primeiro (bugs que atrapalham assistir)

> **Os 14 itens deste grupo foram corrigidos em 25/12/2026** (commits "TV:", "PC:" e "Celular:" depois deste
> documento). No Android simulado foram vistos funcionando os itens 1, 2 e 11; os demais têm só teste
> automático: PC e TV não foram rodados de verdade. No item 10 ficou de fora o botão "Abrir de novo".

1. **Celular, player carregando:** os controles do Media3 (pausa, ±10 s) aparecem por cima de
   "Carregando o vídeo…", e ficam ativos por baixo dos cartões de erro e de fim: dá para tocar o vídeo
   com o cartão de erro na frente. `player_overlay.xml:78-84,182-190,246-254`, `PlayerActivity.kt:200,446-458`. [tela]
2. **Celular, erro em inglês:** link que falha mostra "Source error" e não há "Tentar de novo".
   `PlayerActivity.kt:460-472`. [tela]
3. **PC, vídeo que cai no meio vira "Fim do episódio":** marca como visto e começa o próximo em 10 s.
   `Player.tsx:97`, `playerState.ts:159`, `PlayerView.tsx:435-450`. [código]
4. **PC, mpv que fecha sozinho no meio do vídeo:** o player some sem aviso. `electron/mpv.ts:241-252`. [código]
5. **PC, menu padrão do Electron ativo:** F11 deixa a tela cheia sem volta, Ctrl+R recarrega o player,
   Ctrl+Shift+I abre as ferramentas, Alt mostra um menu em inglês. Não há `Menu.setApplicationMenu`. [código]
6. **PC, "Continuando de X / Começar do início" quase nunca aparece em torrent:** o relógio de 9 s começa
   antes de o vídeo aparecer. `PlayerView.tsx:389-394,655`. [código]
7. **PC, atualização reinicia o app no meio de um vídeo** se o download termina com o player aberto.
   `electron/updates.ts:47-50`. [código]
8. **TV, botão Voltar:** um toque sai do vídeo e solta o torrent; o cartão de fim não tem "Cancelar".
   `TvPlayer.tsx:244,216-229`. [código]
9. **TV, menu "Áudio e legendas":** esquerda/direita não andam quando não há item na mesma altura.
   `src/tv/focus.ts:74`. [código]
10. **TV, sair com Home por mais de 3 min:** volta num erro genérico; o aviso útil ("continua de onde
    parou") fica escondido. `TvPlayer.tsx:100`, `tv/service/server.ts:134-141`. [código]
11. **Celular, "Próximo episódio":** o episódio atual segue tocando por baixo de "Procurando a melhor
    versão…". `PlayerActivity.kt:714-727`. [provável]
12. **Celular, parar antes de o player abrir é ignorado** (ex.: pouco espaço): o player fica em
    "Carregando…" com o erro escondido atrás. `PlayerSession.kt:80-82`. [provável]
13. **Celular, torrent que para no meio:** só o círculo girando, sem pessoas/velocidade nem aviso, por até
    10 min. `PlayerActivity.kt:684-699`, `LibtorrentEngine.kt:247`. [código]
14. **Extensões:** um site lento derruba a resposta de todas as fontes (o app desiste em 15 s).
    `ajudante/.../Buscador.kt:39-56`. [provável]

## 2. Telas e navegação

15. **Celular, página do anime:** "Adicionar à lista" fica depois de toda a lista de episódios.
    `styles.css:878-889`. [tela]
16. **Série ou anime nunca assistido não tem botão "Assistir" no topo.** `TitlePage.tsx:158-160`,
    `EpisodeList.tsx:246-261`. [tela]
17. **Celular, aviso de atualização cobre o menu de baixo** e não dá para fechar enquanto baixa.
    `styles.css:2636-2650`. [código]
18. **Apps instalados mostram 'Ligue com "npm run torrent"'** quando o torrent não liga; celular diz
    "neste computador". `useTorrent.ts:76`, `Torrents.tsx:118`, `LegacyPrompt.tsx`. [código]
19. **Textos em inglês:** sinopses, gêneros dos animes, nomes de filmes ("Inside Out 2" com o arquivo
    "Divertida Mente 2"), formato cru ("MOVIE"), "1 episódios", "Próximo: Ep 5 em agora"; "Próximo"
    aparece duas vezes na página. `AnimeDetail.tsx:67-87`, `Catalog.tsx:127`. [tela]
20. **"Continuar assistindo" mantém título já terminado.** `watched.ts:142-170`. [código]
21. **Minha lista perde a aba e o filtro ao voltar;** fileiras do Início voltam ao começo.
    `MyList.tsx:19-20`. [código]
22. **Botões pequenos para o dedo:** "Ver todos" (60 × 20), × de "Continuar" (29 × 40), × de remover
    add-on/feed (sem confirmação), filtros da Minha lista. [tela para os dois primeiros]
23. **Lista de versões:** título quebra no meio do nome, todas as versões do FenixFlix têm o mesmo título,
    texto cru do Torrentio ocupa a tela. [tela]
24. **Episódios sem miniatura mostram uma caixa vazia.** [tela]
25. **Animes longos:** a lista sempre começa no episódio 1 e carrega de 20 em 20 ou de 100 em 100.
    `EpisodeList.tsx:344-362`. [código]
26. **PC em janela larga:** o topo do filme fica desalinhado do resto. `styles.css:1504-1521`. [provável]
27. **PC:** fileiras do Início sem setas para o mouse; controles do player somem com o ponteiro parado
    em cima; faixa de arrastar ativa com o topo escondido. [código]
28. **Janela entre 641 e 900 px:** os últimos itens do menu de cima ficam cortados. [provável]
29. **Site:** ligar o ajudante depois de abrir a página não é percebido. `useAutoPlay.ts:61-72`. [código]
30. **"Trocar e-mail" termina em tela de erro**, mesmo tendo dado certo; erros de conta caem em
    "Não deu para entrar agora". `client.ts:34-48`, `AccountProvider.tsx:82-95`. [provável]
31. **Sem add-on, nenhuma dica de adicionar um** (o Erai-raws embutido conta como add-on).
    `EpisodeList.tsx:379`. [código]

## 3. Melhorias de uso

32. **Trocar de versão por dentro do player** (PC, TV, celular). Hoje é preciso sair e achar o episódio.
33. **PC:** volume e mudo esquecidos ao fechar o app (`electron/main.ts:98`); abrir o ViStream de novo com
    o player minimizado não traz nada para a frente (`main.ts:441-445`).
34. **Celular:** escolha de áudio/legenda se perde a cada episódio; sem toque duplo para pular 10 s, sem
    zoom para preencher a tela, sem imagem sobre imagem; botões do fone Bluetooth não funcionam; legenda
    padrão com caixa preta; dados móveis só são perguntados no começo do vídeo; "Lembrar a escolha" não
    tem como desfazer.
35. **TV:** entrar com e-mail e senha pelo controle é penoso (um código ou QR resolveria); só o Torrentio
    pode ser adicionado pela TV; texto das versões pequeno (22–23 px); listas longas sem indicação de
    que continuam.
36. **Títulos e sinopses em português** para filmes e séries (precisa de outra fonte de dados).
37. **"ViStream Extensões" tem um ícone que abre as configurações do Android.** [provável]

## Conferido e sem problema

- Nenhuma tela do celular estoura a largura; nenhum botão sem nome; nenhuma imagem sem descrição.
- Barra de cima e menu de baixo do celular não ficam sob a barra de status nem sob a de gestos.
- TV: foco visível, textos de 23 px para cima, visual consistente.
- O instalador publicado do Android mira a versão certa (37).
- Player preso depois que o Android fecha o app em segundo plano: **não reproduzi**.
- Segurança do ajudante local, do app de extensões, dos pedidos entre janelas do PC e da atualização da
  TV: os revisores não acharam falha.

## Não coberto

Lógica de escolha de versão (`rank.ts`, `match.ts`), bibliotecas de terceiros da TV, telas da TV e do PC
que pedem login com conta real, e o app instalado do PC rodando de verdade.

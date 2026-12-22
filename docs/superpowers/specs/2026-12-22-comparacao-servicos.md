# ViStream comparado com os outros serviços

Data: 22 de dezembro de 2026. Versão comparada: 0.7.1.

Este documento diz o que o ViStream já tem, o que os outros serviços têm e ele não, o que vale a pena fazer primeiro e o que não vale. Nada foi programado: cada item escolhido tem um plano pronto em `docs/superpowers/plans/`.

## Resumo

Os oito itens abaixo têm plano pronto, do que mais compensa para o que menos compensa:

| # | Item | O que você ganha | Tamanho | Onde |
|---|---|---|---|---|
| 1 | Marcar episódio como visto sozinho | A lista anda sem você apertar +1, e cada episódio mostra se já foi visto | Pequeno | PC e Android (as marcas aparecem no site) |
| 2 | Pular abertura, recapitulação e créditos | Um botão (e a tecla S) pula a abertura | Médio | PC e Android |
| 3 | Aparência da legenda | Escolher tamanho, cor, fundo e altura | Pequeno | PC e Android |
| 4 | Busca única | Um campo que procura animes, filmes e séries juntos | Pequeno | Todos |
| 5 | Continuações e recomendações de anime | A página do anime mostra a próxima temporada e parecidos | Pequeno | Todos |
| 6 | "Ainda está assistindo?" e timer de dormir | O app não gasta internet a noite toda se você dormir | Pequeno | PC e Android |
| 7 | Aviso de episódio novo | O celular ou o PC avisa quando sai episódio do que você acompanha | Médio a grande | PC e Android |
| 8 | Legendas de add-ons | Achar legenda em português quando o arquivo não traz | Médio | PC e Android |

**Começar por 1, 2 e 3.** São os que mudam o uso de todo dia. Nenhum custa dinheiro, precisa de chave ou mexe no banco. O item 2 pede uma decisão sua sobre o texto da Política de privacidade.

## 1. O que o ViStream tem hoje

Levantado lendo o código, não de memória. "—" quer dizer que não tem.

| Área | PC | Android | Site | Onde está no código |
|---|---|---|---|---|
| Catálogo de animes com filtros | Sim | Sim | Sim | `src/pages/Catalog.tsx` |
| Catálogo de filmes e séries | Sim | Sim | Sim | `src/pages/Titles.tsx` |
| Busca | Separada por tipo | Separada | Separada | `Catalog.tsx` e `Titles.tsx`; `/buscar` só leva aos animes (`src/App.tsx`) |
| Minha lista com status, nota e progresso | Sim, à mão | Sim, à mão | Sim, à mão | `src/lib/list.ts`, `src/components/ListControls.tsx` |
| Continuar assistindo | Animes e séries | Animes e séries | Mostra, mas não grava posição | `src/lib/watched.ts`; `TorrentPlayer.tsx` não usa `resume.ts` |
| Continuar do ponto em que parou | Sim | Sim | — | `src/lib/resume.ts` |
| Calendário da semana | Só animes | Só animes | Só animes | `src/pages/Calendar.tsx` |
| Escolha automática da versão e troca se travar | Sim | Sim | Com o ajudante ligado | `src/lib/useAutoPlay.ts` |
| Próximo episódio sozinho | Sim | Sim | — | `src/components/PlayerView.tsx`, `PlayerActivity.kt` |
| Trocar áudio, legenda e velocidade | Sim | Sim | — | `PlayerView.tsx` (`TracksMenu`), `TrackMenu.kt` |
| Atraso da legenda | Sim | — | — | `PlayerView.tsx` (`sub-delay`) |
| Preferir dublado | Sim | Sim | Na escolha da versão | `src/lib/prefs.ts` |
| Atalhos de teclado no player | Sim | — | Os do navegador | `PlayerView.tsx` |
| Aviso antes de usar dados móveis | — | Sim | — | `MobileData.kt` |
| Conta e sincronização | Sim | Sim | Sim | `src/lib/account/` |
| Baixar e apagar os dados da conta | Sim | Sim | Sim | `src/pages/Account.tsx` |
| Add-ons do Stremio e feeds RSS | Sim | Sim | Sim | `src/lib/addons.ts`, `src/lib/feeds.ts` |
| Atualização pelo próprio app | Sim | Sim | Automática | `electron/updates.ts`, `Updater` |

### Como conferi o que falta

Procurei no código (`src`, `electron`, `helper` e `android/app/src/main`, sem os testes) por cada recurso antes de dizer que falta. Não apareceu nada do próprio app para:

- capítulos do vídeo, pular abertura (`chapter`, `skip`, `abertura`);
- janela pequena por cima das outras (`picture-in-picture`, `setAlwaysOnTop`, `supportsPictureInPicture`; só há a permissão nos trailers do YouTube);
- transmitir para a TV (`cast`, `Chromecast`, `DLNA`; os resultados de "cast" são o elenco dos filmes);
- notificações (só existe a do download no Android, em `HelperService.kt`; a do navegador é recusada em `electron/guard.ts`);
- aparência da legenda (`sub-scale`, `sub-font`, `CaptionStyleCompat`);
- legendas de fora (`sub-add`, `OpenSubtitles`; `parseManifest` recusa add-on que só entrega legenda);
- recomendações e relacionados (`recommendations`, `relations`);
- Trakt, Simkl, AniList com login e importar lista;
- timer de dormir e "ainda está assistindo?";
- perfis, PIN e controle dos pais;
- miniaturas na barra de tempo, baixar para ver sem internet, assistir junto, estatísticas, primeira visita guiada, app de TV.

Terminar um episódio não muda a lista: `saveResume` só anota a posição, e `incrementProgress` só é chamado pelos botões.

## 2. Comparação

"Sim" tem fonte oficial ou da própria empresa, com o número da seção 6. "Não confirmado" quer dizer que não achei uma página que prove; não quer dizer que o serviço não tem.

| Recurso | Quem tem (com fonte) | Não confirmado | ViStream |
|---|---|---|---|
| Pular abertura | Netflix [1], Crunchyroll [2], Plex [3], Jellyfin [4] | Prime Video, Disney+, Stremio oficial | Não |
| Pular créditos | Crunchyroll [2], Plex [5] | os outros | Não |
| "Ainda está assistindo?" | Netflix [6], Plex, com o nome "Passout Protection" [7] | os outros | Não |
| Timer de dormir | Plex no celular (fórum oficial) [8] | os outros | Não |
| Perfis | Netflix [9], Crunchyroll [2], Disney+ [10], Kodi [11], Stremio para apoiadores [12] | — | Não |
| PIN e controle dos pais | Netflix [13][14], Crunchyroll [2], Disney+ [15], Kodi [16], Stremio para apoiadores [12] | — | Não |
| Aviso de episódio novo | Netflix [17]; o AniList tem o aviso na API [18] | Crunchyroll (só confirmei que há ajustes de aviso [19]), Stremio (só vi o texto nas traduções do app [20]). No Plex, um pedido no fórum indica que não tem [21] | Não |
| Baixar para ver sem internet | Netflix [22], Crunchyroll [23], Disney+ [24], Prime Video [25] | — | Não |
| Aparência da legenda | Netflix [26], Disney+ [27], Stremio [12] | Crunchyroll | Não |
| Procurar legenda de fora | Plex, pago [28], Kodi [29], Stremio por add-on [30] | — | Não |
| Assistir junto | Disney+ com SharePlay [31], Plex, que está saindo dos apps novos [32], Jellyfin (só fontes de terceiros) | Prime Video | Não |
| Miniaturas na barra de tempo | Plex [33], Jellyfin [4] | os outros | Só o tempo |
| Transmitir para a TV | Stremio, pelos relatos no GitHub oficial [34] | os outros, nesta pesquisa | Não |
| Janela pequena (picture-in-picture) | — | Não achei página oficial de nenhum dos serviços | Não |
| Lembrar o idioma no próximo episódio | Stremio [12] | — | Em parte: português é preferido, mas a escolha feita no vídeo não passa |
| Zoom da interface | Stremio [12] | — | Não |
| Ajuste do gasto de dados | Netflix [35] | — | Só a pergunta no Android |
| Atalhos de teclado | Netflix [1], Prime Video [36], Stremio [12] | — | Sim |
| Marcar visto sozinho em outro site | Simkl com o Stremio [37] | Trakt (só relatos) | Não |
| Importar a lista do MyAnimeList | Simkl [38] | — | Não |
| Estatísticas do que assistiu | AniList (a API pública devolve os números; testei) | MyAnimeList | Não |
| Relacionados e recomendações de anime | AniList (testei a API) | — | Não |
| Raio X (elenco da cena), resumo da temporada | Prime Video [39][40] | — | Não |
| Guia de TV ao vivo | Stremio [12] | — | Não |

Max: não consegui confirmar nenhum recurso em página oficial, por isso usei o Disney+, como o pedido permitia. MyAnimeList: não achei página oficial sobre avisos ou estatísticas do app.

## 3. O que falta, em ordem de prioridade

A ordem é ganho dividido pelo trabalho. O tamanho vem do código de hoje.

### 1. Marcar visto sozinho — pequeno
- **Ganho:** hoje a lista só anda à mão. Quem assiste 12 episódios precisa apertar +1 doze vezes, e a lista de episódios não mostra o que já foi visto.
- **Quem tem:** Simkl faz isso com o Stremio [37].
- **Trabalho:** o app já sabe quando o episódio terminou (`done` em `resume.ts`). Falta ligar isso à lista e desenhar a marca.
- **Risco:** o episódio seguinte ainda não lançado apareceria como "Assistir"; o plano trata isso.
- **Depende de:** nada.
- Plano: `2026-12-22-visto-automatico.md`

### 2. Pular abertura — médio
- **Ganho:** cerca de 1 min e 30 s por episódio, em todo episódio. É o recurso que mais serviços têm.
- **Trabalho:** duas bases públicas e gratuitas dão os tempos, e muitos arquivos trazem capítulos. É médio porque muda o player do PC e o do Android.
- **Risco:** os tempos vêm de voluntários e podem errar. Por isso o padrão é um botão, e pular sozinho é opcional.
- **Depende de:** decisão sua sobre a Política de privacidade (seção 5).
- Plano: `2026-12-22-pular-abertura.md`

### 3. Aparência da legenda — pequeno
- **Ganho:** legenda legível na TV, em cena clara ou para quem enxerga pouco. Também é acessibilidade.
- **Trabalho:** o mpv e o player do Android já aceitam esses ajustes. Testei no mpv e olhei a imagem.
- **Risco:** legenda de anime (formato ASS) tem estilo próprio; forçar o seu pode estragar algum letreiro. Fica como opção separada.
- Plano: `2026-12-22-aparencia-legenda.md`

### 4. Busca única — pequeno
- **Ganho:** hoje é preciso saber se o título é anime, filme ou série antes de procurar.
- **Trabalho:** as três buscas já existem. Falta a tela que as junta.
- **Risco:** o AniList aceitou 30 pedidos por minuto na medição. O campo espera a pessoa parar de digitar.
- Plano: `2026-12-22-busca-unica.md`

### 5. Continuações e recomendações de anime — pequeno
- **Ganho:** ao terminar uma temporada, a próxima está a um clique. No AniList cada temporada é um título separado, então hoje a pessoa precisa procurar.
- **Trabalho:** uma consulta a mais no AniList, que já é usado, e duas fileiras.
- **Limite:** só animes. O catálogo de filmes e séries (Cinemeta) não tem "parecidos".
- Plano: `2026-12-22-relacionados-anime.md`

### 6. "Ainda está assistindo?" e timer de dormir — pequeno
- **Ganho:** hoje o app passa de episódio em episódio sem fim. Quem dorme perde o ponto e gasta internet.
- **Trabalho:** só no player do PC e no do Android.
- Plano: `2026-12-22-ainda-assistindo.md`

### 7. Aviso de episódio novo — médio a grande
- **Ganho:** saber do episódio sem abrir o app.
- **Trabalho:** no PC é pequeno. No Android precisa de uma tarefa em segundo plano e de uma biblioteca nova (WorkManager, gratuita, do Google).
- **Risco:** o horário é o da TV japonesa ou da estreia, não o de quando a sua fonte tem o vídeo. No PC só avisa com o app aberto. O Android pode atrasar a tarefa.
- Plano: `2026-12-22-avisos-episodio.md`

### 8. Legendas de add-ons — médio
- **Ganho:** filme e série sem legenda em português dentro do arquivo.
- **Limite:** só filmes e séries. Os add-ons de legenda procuram pelo número do IMDb, que o app não tem para animes.
- **Risco:** a legenda pode ser de outra versão e ficar fora de tempo. No Android, falta provar que uma legenda que não baixa não derruba o vídeo.
- Plano: `2026-12-22-legendas-addons.md`

## 4. O que ficou sem plano

### Vale a pena depois
| Ideia | Por que não agora |
|---|---|
| Importar lista do AniList pelo nome de usuário | Testei e funciona sem chave, para listas públicas. Pequeno a médio. Ficou em 9º porque cada pessoa usa uma vez só. É bom para convidados que já usam AniList. |
| Janela pequena por cima das outras | Médio. No Android existe caminho oficial [41]. No PC falta testar o mpv dentro de uma janela pequena e transparente sempre por cima. |
| Atraso da legenda no Android | Só o PC tem. Não verifiquei um jeito simples no player do Android. |
| Continuar de onde parou no site | O player do site não guarda a posição. Pequeno, mas quem assiste usa os apps. |
| Filmes em "Continuar assistindo" | Pequeno. O projeto decidiu deixar filmes de fora; mudar isso é escolha sua. |
| Lembrar o idioma escolhido no próximo episódio | Pequeno no PC e médio no Android. "Preferir dublado" já cobre o caso mais comum. |
| Gêneros de anime em português | Muito pequeno: a tela de animes mostra "Action" e a de filmes mostra "Ação". Pode entrar junto de qualquer item. |

### Não vale a pena
| Ideia | Por quê |
|---|---|
| Baixar para ver sem internet | Grande: o motor de torrent apaga os arquivos ao fechar, de propósito. Guardar cópias também aumenta o risco legal, e os Termos dizem que o app não hospeda vídeo. |
| Assistir junto | Grande: precisa de um servidor em tempo real. O Plex está tirando isso dos apps novos por conta própria [32]. |
| Perfis e PIN | Precisa mudar o banco. O app é só para maiores de 18 anos e cada convidado já tem a própria conta. |
| Transmitir para a TV e app de TV | Grande: o Chromecast não toca muitos dos formatos que o mpv toca, e há relatos de problema com legenda embutida no Stremio [34]. Um cabo HDMI no PC resolve hoje. |
| Miniaturas na barra de tempo | Precisa ler o vídeo inteiro. Num torrent, os pedaços ainda não baixaram, então as imagens gastariam internet e atrasariam o vídeo. |
| Trakt | Precisa de uma chave. Um relato de terceiros diz que, desde 2026, só assinante consegue criar uma; não confirmei em página oficial. |
| Entrar com a conta do AniList ou do Simkl | Precisa registrar o app e guardar uma chave de cada pessoa. O item 1 dá a maior parte do ganho sem isso. |
| Estatísticas e histórico completo | O app guarda só o último episódio de cada título. Guardar tudo pede tipo novo no banco e mudança na Política, para um ganho pequeno. |
| Raio X e resumos por inteligência artificial | Precisa de serviço pago ou de dados que o app não tem. |
| Guia de TV ao vivo | Outro produto: o app é de episódios e filmes. |
| Zoom da interface | O tamanho do texto do Windows e do Android já resolve boa parte. |

## 5. Decisões que são suas

| Decisão | Itens | O que recomendo |
|---|---|---|
| Citar `api.aniskip.com` e `api.theintrodb.org` na Política de privacidade. Eles recebem o IP e o número do episódio, sem nome nem e-mail. | 2 | Atualizar o texto. Trocar `TERMS_VERSION` faz todo mundo aceitar de novo; você decide se a mudança pede isso. |
| Essas duas bases não têm termos de uso que eu tenha achado. | 2 | Usar com cuidado: poucos pedidos, resposta guardada e nada quebra se saírem do ar. |
| Biblioteca nova no Android (WorkManager 2.12.0, gratuita). | 7 | Aceitar, se quiser aviso com o app fechado. |
| Aceitar add-ons de legenda que a pessoa cola. | 8 | Aceitar, sem trazer nenhum instalado nem sugerido. |
| Atualizar o README. Ele diz perto do começo que não há conta nem servidor, e hoje há. | — | Corrigir quando mexer nele. |

**Custo:** nenhum dos oito. **Chave de API:** nenhum dos oito. **Banco hospedado:** nenhum dos oito.

**Cuidado com versões antigas do app:** as preferências vão inteiras para a conta. A 0.7.1 e as anteriores jogam fora as opções que não conhecem quando a pessoa muda "Preferir dublado" nelas. Os itens 2 e 3 incluem a correção, que só vale para quem atualizar.

## 6. Fontes

1. Netflix, atalhos (S pula a abertura): https://help.netflix.com/en/node/24855
2. Crunchyroll, recursos dos planos: https://www.crunchyroll.com/th/news/announcements/2026/2/2/crunchyroll-updates-membership-pricing-to-give-fans-more-of-what-they-love
3. Plex, pular conteúdo: https://support.plex.tv/articles/skip-content/
4. Jellyfin 10.10 (trechos e miniaturas): https://jellyfin.org/posts/jellyfin-release-10.10.0/
5. Plex, créditos: https://support.plex.tv/articles/credits-detection/
6. Netflix, "Are you still watching?": https://help.netflix.com/en/node/114059
7. Plex, "Passout Protection": https://support.plex.tv/articles/htpc-settings/
8. Plex, timer de dormir (fórum): https://forums.plex.tv/t/newly-released-feature-sleep-timer/613878
9. Netflix, perfis: https://help.netflix.com/en/node/10421
10. Disney+, perfis infantis: https://help.disneyplus.com/cs/article/disneyplus-kids-profiles
11. Kodi, perfis: https://kodi.wiki/view/Profiles
12. Stremio, atualização 85: https://blog.stremio.com/stremio-tech-update-85-stremio-desktop-and-stremio-web-update/
13. Netflix, PIN do perfil: https://help.netflix.com/en/node/114277
14. Netflix, controle dos pais: https://help.netflix.com/en/node/264
15. Disney+, controle dos pais: https://help.disneyplus.com/en-GB/article/disneyplus-en-dk-parental-controls
16. Kodi, bloqueio com PIN: https://kodi.wiki/view/Settings/Interface/Master_lock
17. Netflix, avisos no app: https://help.netflix.com/en/node/64175
18. AniList, `AiringNotification`: https://docs.anilist.co/reference/object/airingnotification
19. Crunchyroll no Android: https://help.crunchyroll.com/hc/en-us/articles/22701390449044-How-do-I-watch-Crunchyroll-on-my-Android-device
20. Stremio, traduções: https://github.com/Stremio/stremio-translations
21. Plex, pedido de aviso de episódio (fórum): https://forums.plex.tv/t/notifications-for-new-and-upcoming-episodes/786138
22. Netflix, baixar: https://help.netflix.com/en/node/54816
23. Crunchyroll, baixar: https://help.crunchyroll.com/hc/en-us/articles/19203280609172-How-do-I-download-content-to-watch-when-you-re-offline
24. Disney+, baixar: https://help.disneyplus.com/article/disneyplus-en-mt-downloads
25. Prime Video, ajuda: https://www.primevideo.com/help
26. Netflix, aparência da legenda: https://help.netflix.com/en/node/100267
27. Disney+, aparência da legenda: https://help.disneyplus.com/article/disneyplus-en-us-format-captions
28. Plex, busca de legenda: https://support.plex.tv/articles/subtitle-search/
29. Kodi, legendas: https://kodi.wiki/view/Subtitles
30. Stremio, recursos de add-on: https://stremio.github.io/stremio-addon-sdk/api
31. Disney+, SharePlay: https://help.disneyplus.com/en-GB/article/disneyplus-en-bg-share-play
32. Plex, assistir junto: https://support.plex.tv/articles/watch-together/
33. Plex, miniaturas: https://support.plex.tv/articles/202197528-video-preview-thumbnails/
34. Stremio, legenda no Chromecast: https://github.com/Stremio/stremio-features/issues/303
35. Netflix, gasto de dados: https://help.netflix.com/en/node/87
36. Prime Video, atalhos: https://www.primevideo.com/help/ref=atv_hp_nd_cnt?nodeId=GE4VW9VWJD7FM6DR
37. Simkl com o Stremio: https://simkl.com/apps/stremio/
38. Simkl, importar do MyAnimeList: https://docs.simkl.org/how-to-use-simkl/getting-started/import-export-data/importing-to-simkl/myanimelist
39. Prime Video, X-Ray: https://www.aboutamazon.com/news/entertainment/what-is-x-ray-on-prime-video
40. Prime Video, resumos: https://www.aboutamazon.com/news/entertainment/amazon-prime-video-x-ray-recaps
41. Android, picture-in-picture: https://developer.android.com/develop/ui/views/picture-in-picture

### Testes feitos por mim em 22/12/2026
- **AniSkip, TheIntroDB, AniList, Cinemeta e um add-on de legendas:** chamados direto, sem chave e sem nenhum dado do projeto.
- **mpv 0.42:** aberto à parte, com arquivos de teste, para capítulos, legenda externa e aparência da legenda.
- **Media3 1.11.2:** lido por dentro da biblioteca que o projeto já usa. Não rodei nada num celular nem no emulador.

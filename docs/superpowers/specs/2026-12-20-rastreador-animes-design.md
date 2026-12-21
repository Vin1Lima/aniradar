# AniRadar: rastreador de animes (design)

Data: 2026-12-20

## Intenção

O usuário queria um app "estilo Crunchyroll, sem anúncios". Assistir vídeos de fontes piratas
(BluDV, Torrentio) ficou fora do escopo. O que ele escolheu foi um **rastreador de animes**:
um lugar bonito, sem anúncios, para acompanhar o que está assistindo, ver o que sai
na semana e descobrir **onde assistir legalmente**. O app abre o serviço oficial para tocar o vídeo.

## Objetivos

- Tela inicial com: **Continuar assistindo** (com +1 episódio), **Sai hoje / esta semana**
  (contagem regressiva do próximo episódio) e **Temporada atual** (por popularidade).
- Página do anime: banner, capa, sinopse, gêneros, nota, estúdio, episódios,
  **Onde assistir** (links oficiais de streaming) e controles de status/episódio/nota.
- Status da lista: Assistindo, Planejo assistir, Completo, Pausado, Larguei.
- Minha lista (agrupada por status), Busca (nome + filtro de gênero e ano), Calendário semanal
  dos animes da lista.
- Visual escuro com destaque laranja e capas grandes. Sem nome nem logo de terceiros.
- Instalável como aplicativo (PWA) no Windows e no celular.

## Não-objetivos

- Tocar vídeos ou integrar fontes piratas.
- Login, contas ou sincronização com AniList/MyAnimeList (pode vir depois).
- Séries e filmes que não são anime.

## Anti-objetivos

- Qualquer anúncio, rastreamento ou servidor próprio guardando dados do usuário.
- Visual que copie a identidade de um serviço real.

## Restrições

- Dados de anime vêm da API GraphQL pública do AniList (`https://graphql.anilist.co`),
  sem chave. Limite de cerca de 30 requisições/min: cache em memória e evitar requisições repetidas.
- A lista do usuário fica no `localStorage` do navegador.
- Nenhuma operação git: o usuário publica a pasta no próprio repositório.

## Abordagens consideradas

1. **App web (PWA) com React + Vite + TypeScript**: escolhida. Roda em qualquer
   navegador, dá para instalar no PC e no celular e publicar de graça (GitHub Pages, Vercel).
2. App desktop Electron: mais pesado e só para PC, sem ganho para um rastreador.
3. HTML/JS puro sem build: mais simples, mas fica difícil organizar com 5 telas e testes.

## Decisões técnicas (minhas, como construtor)

- React 19 + Vite + TypeScript, React Router (HashRouter, para funcionar em hospedagem estática).
- Vitest + Testing Library para a lógica (armazenamento da lista, formatação de contagem, temporada atual).
- `vite-plugin-pwa` para tornar instalável.
- CSS próprio (sem framework), interface em português.
- Nome "AniRadar" é provisório.

## Deixado para o construtor

- Layout exato de cada tela, dentro do visual descrito.
- Tratamento de erro/limite da API: mensagem amigável com "tentar de novo".

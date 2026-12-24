# ViStream para TVs Samsung — plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execução direta nesta sessão.

**Goal:** pacote `.wgt` do ViStream para TVs Samsung de 2017 em diante, com torrent interno de 2019 em diante.
**Architecture:** a TV é mais uma ponte (`window.aniradar`), com serviço Node próprio e player AVPlay.
**Tech Stack:** React 19, Vite 8, Babel (ES5), core-js, torrent-stream (MIT), AVPlay.
**Spec:** docs/superpowers/specs/2026-12-24-tv-samsung-design.md

## Global Constraints
- App em ES5 para Chromium 47; serviço em ES5 para Node 4.4; porta 8787, só em 127.0.0.1.
- Sem código de projetos GPL (stremio-tv, hush-tv): só fatos.
- Textos em português. Os 693 testes atuais continuam passando.

## Review Focus
- Voltar no vídeo para um pedaço já apagado da memória: baixa de novo, não trava.
- MKV sem índice (Cues) ou com legenda comprimida: não quebra; sem falas, some da lista.
- Trocar de episódio enquanto o anterior ainda abre: respostas atrasadas do AVPlay são ignoradas.
- Painel aberto (faixas, escolha, sair): as setas não escapam para trás dele.
- Serviço que não liga (TV antiga): o app abre, diz por que e toca só vídeo direto.

## Tarefas
1. **Loja de pedaços** `tv/service/store.ts`: `createStore(limitBytes)`; `put/get/evict(keep)`; teste de limite.
2. **Motor** `tv/service/engine.ts`: `createTvEngine(): Engine` (contrato de `helper/types.ts`), pedaço apagado volta a ser pedido.
3. **MKV** `tv/service/mkv.ts`: `openMkv(read, size)` → `{tracks, cues(track, from, to)}`; testes com MKV montado no teste e um real do ffmpeg, se houver.
4. **Servidor** `tv/service/server.ts` e `main.ts`: rotas do contrato e `/subs`; testes por HTTP de verdade.
5. **Legenda** `src/tv/subtitles.ts`: `parseSubs(text)`, `assText(line)`, `activeCues(cues, t)`.
6. **AVPlay** `src/tv/avplay.ts`: `createAvPlayer(api, onState)`; testes com um AVPlay falso que recusa chamada em estado errado.
7. **Ponte** `src/tv/bridge.ts` e serviço `src/tv/service.ts`.
8. **Ranking** `src/lib/rank.ts`: `ctx.tv`.
9. **Foco** `src/tv/focus.ts`, `keys.ts`, `Picker.tsx`.
10. **Player** `src/tv/TvPlayer.tsx`.
11. **Telas** `src/tv/TvApp.tsx`, `TvNav`, `TvSearch`, `TvSettings`, `tv.css`.
12. **Pacote** `vite.tv.config.ts`, `tv/config.xml`, `scripts/tv.mjs`; conferência de ES5.
13. **Revisão** por um agente novo; correções com teste; README de instalação.

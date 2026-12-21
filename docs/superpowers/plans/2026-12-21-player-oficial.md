# Player oficial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Tocar trailers e playlists oficiais do YouTube dentro do AniRadar.

**Architecture:** Função pura `getVideoSources(media)` em `src/lib/video.ts` transforma os dados do AniList em fontes incorporáveis. O componente `VideoPlayer` mostra a fonte escolhida num iframe. `TrailerModal` reaproveita o `VideoPlayer` no destaque da tela inicial.

**Tech Stack:** igual ao projeto (React 19, Vitest).

**Spec:** `docs/superpowers/specs/2026-12-21-player-oficial-design.md`

## Global Constraints

- Sem git. Embeds só de `youtube-nocookie.com` e `dailymotion.com`. Textos em pt-BR.

## Review Focus

1. URL do YouTube em formatos variados (`youtube.com`, `www.`, `m.`, `youtu.be`, sem `https`, com parâmetros extras): reconhecer ou ignorar sem quebrar. (Task 1)
2. Link de canal ou URL inválida: não vira embed. (Task 1)
3. `trailer` nulo e nenhuma playlist: a seção Assistir não aparece. (Task 2)
4. IDs com caracteres estranhos: só aceitar `[A-Za-z0-9_-]`, para não injetar coisas no src do iframe. (Task 1)
5. Janela do trailer: Esc fecha e a rolagem da página volta ao normal. (Task 3)

---

### Task 1: `src/lib/video.ts`

**Interfaces — Produces:**
- `interface VideoSource { key: string; label: string; embedUrl: string; watchUrl: string; kind: 'trailer' | 'episodes' }`
- `youtubeEmbed(url: string): { embedUrl: string; watchUrl: string } | null`
- `getVideoSources(media: Pick<Media, 'trailer' | 'externalLinks'>): VideoSource[]`: o trailer vem primeiro (label "Trailer"). Depois uma fonte por link `STREAMING` do YouTube que possa ser incorporado, com label `Episódios (YouTube)` ou `Episódios (YouTube · <language>)`. Remove duplicados pelo `embedUrl`.
- `Media.trailer: { id: string; site: string; thumbnail: string | null } | null` (em types.ts e na query `MEDIA_FIELDS`).

- [ ] Testes (devem falhar primeiro):
  - playlist `https://www.youtube.com/playlist?list=PLabc_-1` vira `https://www.youtube-nocookie.com/embed/videoseries?list=PLabc_-1`
  - `youtube.com/playlist?list=PLx` (sem esquema) é aceita
  - `https://youtu.be/dQw4w9WgXcQ` vira `/embed/dQw4w9WgXcQ`
  - `https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10` vira `/embed/dQw4w9WgXcQ`
  - `https://www.youtube.com/@AniOneAsia` vira `null`
  - `https://www.youtube.com/c/AniOneAsia` vira `null`
  - `https://evil.com/playlist?list=PLx` vira `null`
  - `list=PL"><script>` vira `null`
  - `getVideoSources`: o trailer do YouTube vem primeiro. O do Dailymotion vira `https://www.dailymotion.com/embed/video/ID`. Links duplicados aparecem uma vez. Link de canal e link que não é STREAMING são ignorados. Os labels seguem o formato acima.
- [ ] Implementar e rodar `npx vitest run`, que deve passar.

### Task 2: `VideoPlayer` e a página do anime

**Interfaces — Produces:** `<VideoPlayer sources={VideoSource[]} autoPlay?: boolean />`. Mostra botões de fonte (role `tab`) quando há mais de uma. Iframe com `title` = label da fonte, `allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"`, `allowFullScreen` e `referrerPolicy="strict-origin-when-cross-origin"`. Link "Abrir no YouTube ↗" (ou "Abrir no Dailymotion ↗"). Aviso sobre bloqueio no Brasil.

- [ ] Testes: com 2 fontes, o iframe começa com a 1ª e clicar na aba "Episódios…" troca o `src`. `autoPlay` acrescenta `autoplay=1` ao src (com `?` ou `&`).
- [ ] AnimeDetail: seção "Assistir" (só se `sources.length > 0`) acima de "Onde assistir".

### Task 3: Botão Trailer no destaque da tela inicial

**Interfaces — Produces:** `<TrailerModal source={VideoSource} onClose={() => void} />`, com `role="dialog"`, `aria-modal`, botão "Fechar" (×). Esc e clique no fundo fecham. `document.body.style.overflow = 'hidden'` enquanto está aberta, restaurado ao fechar.

- [ ] Testes: Esc chama `onClose`. Clicar no fundo chama `onClose` e clicar no conteúdo não. O overflow do body é restaurado ao desmontar.
- [ ] Home: botão "▶ Trailer" no destaque quando ele tem trailer.

### Task 4: Verificação

- [ ] `npm test` e `npm run build` passam. No navegador: a página do Frieren mostra Trailer e Episódios, e trocar de fonte funciona. O trailer da tela inicial abre e fecha. Sem erros no console.

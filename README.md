# AniRadar

Rastreador de animes sem anúncios. Acompanhe o que você está assistindo, veja quando sai o
próximo episódio e descubra **onde assistir legalmente** (Crunchyroll, Netflix, Prime e outros).

- **Início**: destaque da temporada, *Continuar assistindo* (com botão +1), *Sai esta semana* e a temporada atual.
- **Página do anime**: sinopse, nota, estúdio, contagem para o próximo episódio, links oficiais de onde assistir e controles da sua lista.
- **Minha lista**: Assistindo, Planejo assistir, Completo, Pausado e Larguei.
- **Buscar**: por nome, gênero e ano.
- **Calendário**: os episódios da semana dos animes que você acompanha.

A lista fica salva no próprio navegador (`localStorage`). Não há conta, servidor nem rastreamento.
Também dá para instalar como aplicativo (PWA) no PC e no celular.

## Rodando

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # roda os testes
npm run build    # gera a versão final em dist/
```

## Publicando no GitHub Pages

1. Rode `npm run build`.
2. Publique o conteúdo da pasta `dist/` (por exemplo, com a GitHub Action oficial
   "Deploy static content to Pages" apontando para `dist`, ou com o pacote `gh-pages`).

O app usa rotas com `#` (HashRouter) e caminhos relativos, então funciona em qualquer subpasta.

## Créditos

Dados fornecidos por [AniList](https://anilist.co). Este projeto não tem ligação com nenhum serviço de streaming.

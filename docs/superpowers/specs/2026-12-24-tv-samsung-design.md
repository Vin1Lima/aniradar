# ViStream para TVs Samsung — desenho

Aprovado pelo usuário em 2026-12-24, com a mudança "uma geral para todas as smart TV Samsung".

## Para quê
Assistir na TV, só com o controle remoto, com a mesma conta, lista, add-ons e ponto de parada dos
outros aparelhos, sem PC ligado.

## TVs
| Ano (Tizen) | Navegador | App e vídeo direto | Torrent na TV |
|---|---|---|---|
| 2019 em diante (5.0+) | Chromium 63+ | sim | sim |
| 2017 e 2018 (3.0 e 4.0) | Chromium 47 e 56 | sim | não: o serviço interno exige certificado de parceiro da Samsung |
| 2015 e 2016 (2.x) | WebKit antigo | não | não |

O Node do serviço vai do 4.4 (até o Tizen 5.5) ao 18: o serviço sai em ES5, num arquivo só.

## Caminhos
1. **App próprio, com o torrent num serviço dentro do pacote (escolhido).** Sozinho na TV; mais lento que o PC.
2. TV usando o PC como servidor: rápido, mas pede PC ligado.
3. O site na TV: sem torrent e ruim no controle.

## Partes
- **Serviço** (`tv/service/`): fala o mesmo contrato HTTP do ajudante do PC (`/status`, `/feed`, `/torrents`,
  `/stream`) em `127.0.0.1:8787`, mais `/subs` (faixas e falas de legenda do MKV). Um torrent por vez, em
  memória com limite (48 MB; pedaços já vistos saem e são baixados de novo se a pessoa voltar).
- **Ponte** (`src/tv/bridge.ts`): a TV se apresenta como `window.aniradar`, como no Android. `useAutoPlay`,
  troca automática de versão e ponto de parada funcionam sem mudar.
- **Player** (`src/tv/avplay.ts` e `TvPlayer.tsx`): AVPlay da Samsung por baixo da página; controles, faixas,
  legendas, pular abertura e próximo episódio desenhados por nós.
- **Legendas**: lidas por nós (SRT/ASS dentro do MKV e arquivos soltos). As do AVPlay são o plano B.
- **Telas**: as páginas atuais (Início, Animes, Filmes, Séries, detalhe, Minha lista, entrada) com folha de
  estilo própria para 1920×1080 e menu lateral; Buscar e Ajustes são novas.
- **Controle remoto** (`src/tv/focus.ts`): foco por posição na tela, preso ao painel aberto, com rolagem.
  Escolhas (`<select>`) abrem numa lista grande; campos só abrem o teclado com OK.
- **Pacote** (`scripts/tv.mjs`): gera `release/ViStream-X.wgt`, sem assinatura. Assinar pede o certificado
  Samsung da pessoa, feito por ela.

## Regras
- Áudio que a TV não toca (DTS, TrueHD, FLAC) manda a versão para o fim da fila, com o motivo escrito.
- Voltar no Início pergunta antes de sair. Protetor de tela desligado só enquanto toca. App em segundo plano
  suspende o vídeo. Queda da internet mostra aviso.
- O CSS da TV não usa variáveis, grid, gap, inset nem aspect-ratio (faltam nas TVs antigas).
- Site, PC e Android não mudam de comportamento.

## Fora desta versão
Loja da Samsung, trailers, atualização pela própria TV, velocidade 1,25×/1,5× (o AVPlay só aceita inteiros),
gestão de add-ons pela TV (vêm da conta).

## O que só uma TV de verdade prova
Serviço ligando em cada ano, AVPlay com os arquivos reais, memória, velocidade do torrent e teclado da TV.

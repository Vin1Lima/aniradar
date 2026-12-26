# Assistir no Discord (PC)

**Para quê:** ver um filme com amigos numa chamada do Discord, em que só quem começa precisa do ViStream.
O que essa pessoa faz no player (tocar, pausar, avançar, trocar de vídeo, áudio ou legenda) vale para todos.

**Aprovado em 25/12/2026**, depois de um teste em que o Sintel tocou numa Atividade do Discord sem travar.

## Fatos que o teste mostrou
- O Discord do PC não decodifica H.264 (`kUnsupportedConfig`). AV1 e VP9, sim. Usamos AV1 + Opus.
- WebRTC não funciona em Atividades; HTTPS comum passa. O vídeo vai em pedaços.
- Go Live está suspenso no Brasil (ANPD), então compartilhar a tela não serve de reserva.
- O mpv já instalado converte, grava a legenda na imagem e pode ser pausado pelo canal dele.

## Caminhos considerados
1. **Atividade com vídeo saindo do PC (escolhido):** amigos só precisam do Discord. Custa envio (~4 Mbps por amigo).
2. Compartilhar a tela: suspenso no Brasil.
3. Sala sincronizada entre ViStreams: todos precisam do aplicativo. Fica como alternativa se o Discord barrar vídeo.

## Como funciona
- `electron/party/converter.ts`: um segundo mpv lê o mesmo vídeo e grava pedaços AV1 de ~2 s numa pasta temporária.
  Fica de 60 a 90 s à frente de quem assiste e apaga o que ficou 5 min para trás. Pular para fora do que está
  pronto, ou trocar áudio/legenda, começa uma conversão nova naquele ponto (um "trecho").
- `electron/party/encoder.ts`: usa a placa (NVIDIA, Intel, AMD) em até 1080p; sem AV1 na placa, o processador em até 720p.
- `electron/party/server.ts`: servidor em 127.0.0.1, só leitura, com a página, o estado e os pedaços. Nada que venha
  de fora comanda o player.
- `electron/party/tunnel.ts`: túnel temporário do cloudflared já instalado no PC. Fica aberto até "Encerrar" ou fechar o app.
- `electron/party/page/`: a página da Atividade. Segue o relógio de quem começou; só tem volume.
- Player: botão "Assistir no Discord", com endereço para copiar, passos e quantas pessoas estão vendo.
- **Desligado por padrão**, em Minha conta, e só no PC.

## Fora desta etapa
- Baixar ou instalar o cloudflared pelo app.
- Vídeo HDR: as cores saem lavadas (sem conversão de HDR para SDR).
- Publicar: só com o OK do dono.

## Endereço fixo (aprovado em 25/12/2026; porta de entrada abaixo; ainda não publicado)
- No portal do Discord, uma vez só e nesta ordem: `/conta` → Supabase, `/sala/{subdomain}` →
  `{subdomain}.trycloudflare.com`, `/` → `vin1lima.github.io/aniradar/discord`.
- `electron/party/site.ts` põe no site a mesma página que o PC serve; só o `config.js` muda.
- `src/components/PartyAddress.tsx` anota a sala na conta (`anotar_sala`) e renova a cada 4 minutos; a página
  pergunta com `sala_aberta`. Sem renovação, a sala deixa de valer em 10 minutos.
- Se não der para anotar, o painel volta ao jeito manual.
- O código do aplicativo é público e vale para a primeira conta que o usar.
- Confirmado no Discord em 25/12/2026, com túneis no lugar do site e do Supabase: a linha com `{subdomain}`
  funciona, o cabeçalho `apikey` passa, e a atividade aberta acha a sala nova sem mexer no portal.
- Migração `20261225230000_salas_discord.sql` aplicada no Supabase em 25/12/2026. A `20261222120000_limite_dados.sql`,
  mais antiga, segue sem aplicar: um `db push` comum a levaria junto ou reclamaria da ordem.
- O aviso do Supabase sobre `sala_aberta` ser aberta a visitantes é esperado: quem está na atividade não tem conta.
- A Política de privacidade cita a sala, e "Baixar meus dados" traz a linha dela. Como é opcional e nasce desligado,
  `TERMS_VERSION` não mudou.
- Publicado na 0.11.0 e confirmado no Discord com a conta, o Supabase e a página do site (25/12/2026). O painel
  não tem mais o jeito manual: sem o Application ID, diz o que falta em vez de mandar mexer no portal.

## Quem pode entrar (aprovado em 25/12/2026)
- O código do aplicativo é público, então achar a sala não basta: `electron/party/door.ts` só libera nome e vídeo
  para atividades aceitas por quem começou.
- Quem está na mesma atividade manda o mesmo `instance_id`: uma resposta vale para todos. Fora do Discord, cada página
  é um pedido.
- O número de 4 dígitos é sorteado no PC, para ninguém escolher o de outra atividade.
- A resposta vale até a sala fechar. Recusada, a atividade só volta a pedir se for aberta de novo no Discord.
- Limites: até 5 pedidos por vez; quem foi aceito pode repassar o acesso enquanto a sala estiver aberta.

## Link para o navegador (aprovado em 26/12/2026; ainda não publicado)
- O recurso passa a se chamar "Assistir com amigos". A sala dá um link que abre no navegador, sem Discord, conta ou
  Application ID; a atividade do Discord continua como opção.
- O link é `https://<túnel>.trycloudflare.com/#<chave>`. A chave (`Door.key`, 18 bytes sorteados) vale só para aquela
  sala, e quem a tem entra sem pedir. Depois do `#`, ela não vai no pedido da página. Sem a chave, a página pede
  permissão com número, como antes.
- Quem recebe o link pode repassar. O limite de 20 pessoas vale para todos.
- A página ganhou tela cheia: botão, dois cliques no vídeo ou tecla F.
- iPhone: fora por enquanto. A página usa MediaSource e AV1; atender exigiria outra conversão (H.264).

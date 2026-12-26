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
- Endereço fixo: hoje o endereço muda a cada vez que o app abre e precisa ser colado no portal do Discord.
- Baixar ou instalar o cloudflared pelo app.
- Vídeo HDR: as cores saem lavadas (sem conversão de HDR para SDR).
- Publicar: só com o OK do dono.

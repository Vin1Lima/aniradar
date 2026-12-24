# Atualização automática do app da TV Samsung

**Por quê:** no PC e no Android o ViStream se atualiza sozinho; na TV era preciso reinstalar pelo PC. Um app
de fora da loja não pode instalar outro pacote, mas pode trocar as próprias telas.

**Como fica:** ao abrir, se há versão nova, pergunta "Atualizar agora?". Aceitando, baixa, confere e reabre na
versão nova. "Agora não" pergunta de novo na próxima abertura. Nunca aparece por cima de um vídeo.

## Partes
- **Publicação:** o GitHub Pages leva `tv/update.json` (`version`, `shell`, `files`: nome, tamanho e SHA-256) e os
  arquivos `app-<hash>.js` e `app-<hash>.css`.
- **`shell`:** impressão digital do que só muda reinstalando (serviço de torrent, config.xml, index.html, start.js,
  letras). Se a da versão nova for outra, a TV avisa que ela precisa ser instalada pelo PC (uma vez por versão).
- **`src/tv/update.ts`:** procura, baixa do endereço fixo por https, confere tamanho e SHA-256, guarda no IndexedDB
  e marca qual versão abrir (localStorage `vistream:tv-update`).
- **`tv/start.js`:** abre a versão guardada ou a do pacote. A nova tem de dizer que abriu (`vistreamTv.ok()`); se não
  disser, vai para `bad` e volta a anterior, ou a do pacote. Três aberturas sem sucesso também contam como defeito.
- **TV que não deixa rodar o que foi baixado:** o start.js testa com um script mínimo antes; se for barrado, abre a
  do pacote e o app passa a só avisar.

## Alternativas descartadas
- Só avisar: toda atualização pediria o PC.
- App hospedado (abrir o site direto): sem internet não abre, e página de fora não alcança o player da TV.

## Limite
O SHA-256 garante que o arquivo chegou inteiro; a origem é garantida pelo https do GitHub do dono, como no PC.

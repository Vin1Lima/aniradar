# Add-on Erai-raws

Um add-on no protocolo do Stremio, no estilo do Torrentio, para o catálogo da Erai-raws. Funciona no Stremio e no ViStream.

- **Catálogo:** lista todos os animes do site, com os títulos tirados do sitemap. Tem três listas: atualizados, A–Z e busca. Em segundo plano, o add-on lê a página de cada anime para pegar nome, capa, sinopse e o número no Kitsu. Esses dados ficam guardados em `.cache/`.
- **Vídeos:** os torrents são pedidos como no Torrentio, com `series/kitsu:ID:EP` e `movie/kitsu:ID`. Também aceita `erai:SLUG:EP`. Os magnets vêm de duas fontes:
  - a página do anime aberta com login de membro (`ERAI_USER`/`ERAI_PASS`);
  - o feed RSS da conta (`ERAI_FEED` ou `ERAI_TOKEN`).

## Como usar

1. Copie `.env.example` para `.env` e preencha o login, o feed ou os dois.
2. **ViStream de desktop** (`npm run app`): o app liga o add-on sozinho. Ele lê o login de `erai-addon/.env` e, se não achar, de `erai.env` na pasta de dados do app.
3. **ViStream no navegador** (`npm run dev`): rode `npm run erai` antes. A Erai-raws já é fonte embutida dos animes, então não precisa colar o manifest.
4. **Stremio:** adicione `http://127.0.0.1:7010/manifest.json`.

Se um anime não trouxer nenhum vídeo, a página logada dele fica guardada em `.cache/pagina-SLUG.html`, para conferir o que o site mostrou.

## Em outros aparelhos (celular, TV, outro PC)

1. Instale o cloudflared uma vez: `winget install --id Cloudflare.cloudflared`.
2. Feche o `npm run erai` e rode `npm run erai:tunnel`. Esse comando liga o add-on e o túnel juntos.
3. O terminal mostra o link `https://….trycloudflare.com/CHAVE/manifest.json`. O mesmo link fica guardado em `.cache/link-remoto.txt`.
   - **ViStream no outro aparelho:** cole o link em Torrents → Add-ons.
   - **Stremio:** cole o link no campo de busca de add-ons, ou abra o link `stremio://` que o terminal mostra.

Quem chega pelo túnel só entra com a chave secreta (`ERAI_KEY` no `.env`). A chave é criada sozinha na primeira vez. Sem ela, o add-on responde 404. Neste PC, o ViStream continua entrando sem a chave.

O endereço `trycloudflare.com` muda toda vez que o túnel liga, e o PC precisa ficar ligado.

## No ar 24 horas (Render, plano grátis)

O `render.yaml` na raiz do projeto descreve o serviço, e o `Dockerfile` desta pasta monta o add-on.

1. Em render.com, entre com a conta do GitHub e vá em **New → Blueprint**. Escolha este repositório.
2. O Render pede quatro valores. Eles ficam só no Render, nunca no código:
   - `ERAI_USER` e `ERAI_PASS`: login da Erai-raws.
   - `ERAI_FEED`: link do feed RSS da conta.
   - `ERAI_KEY`: chave secreta do endereço, só com letras, números, `-` e `_`, com 16 caracteres ou mais.
3. Quando terminar, o add-on fica em `https://SERVICO.onrender.com/ERAI_KEY/manifest.json`.
4. O plano grátis dorme depois de ~15 min sem uso. Para não dormir, crie um monitor grátis (UptimeRobot ou cron-job.org) que chame `https://SERVICO.onrender.com/health` a cada 5–10 min.

`GET /status` mostra quantos animes já estão no índice.

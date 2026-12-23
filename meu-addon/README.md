# Add-on Animes Dublados

Lê o seu site inteiro e entrega ao ViStream os episódios dublados que achar nele.

1. Em `meu-addon/config.json`, coloque o endereço do site em `linkDoSite`:
   `"linkDoSite": "https://www.seusite.com/"`
2. `npm run meu-addon` (deixe aberto enquanto assiste)
3. No ViStream, em **Torrents → Add-ons do Stremio**, cole `http://127.0.0.1:7020/manifest.json`.

Os vídeos aparecem na lista **Versões** de cada episódio. O terminal mostra quantos foram achados e por
que algum ficou de fora; `http://127.0.0.1:7020/site.json` lista tudo por título.

## Configuração: `meu-addon/config.json`

| Campo | O que é |
|---|---|
| `linkDoSite` | a página inicial do seu site |
| `nome` | o nome no ViStream (se mudar, cole o link do manifest de novo) |
| `soDublados` | `true` entrega só os dublados em português |
| `tudoDublado` | `true` se o site só tem dublados e não escreve isso nas páginas |
| `maximoDePaginas` | opcional; quantas páginas ler (5000) |
| `apelidos` | opcional; quando o site usa um nome que os catálogos não conhecem: `{ "Nome no site": "Nome no ViStream" }` |
| `linkDaLista` | opcional; uma lista **em JSON** (formato abaixo). Vazio, vale o `torrents.json` |

Depois de mudar, pare com Ctrl+C e rode de novo.

## Como ele lê o site

- Segue os links e o `sitemap.xml`, só dentro do seu site, e lê tudo de novo a cada seis horas.
- Acha vídeo direto (`.mp4`, `.m3u8`, `.mkv`, `.webm`), `.torrent` e magnet, inclusive no player do próprio site.
- O anime, a temporada, o episódio e o "Dublado" vêm dos títulos, dos textos perto do vídeo e do endereço da página.
- Não abre players de outros sites, nem páginas que exigem login ou que só aparecem com JavaScript.
- Vídeo direto toca no app do computador; no navegador e no celular, o ViStream só mostra os torrents.

## Com o PC desligado (Render, plano grátis)

O `render.yaml` na raiz do projeto descreve o serviço, e o `Dockerfile` desta pasta monta o add-on. O
`config.json` não vai junto: no servidor valem as variáveis abaixo.

1. Crie uma chave secreta: `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`.
2. Com o código no GitHub, entre em render.com com a conta do GitHub e vá em **New → Blueprint**. Escolha este
   repositório e a branch em que o código está. Se o Blueprint já existe (Erai-raws), abra-o e sincronize.
3. Preencha as variáveis do serviço `meu-addon`. Elas ficam só no Render, nunca no código:
   - `MEU_ADDON_SITE`: a página inicial do seu site.
   - `MEU_ADDON_KEY`: a chave secreta (letras, números, `-` e `_`; 16 ou mais).
   - `MEU_ADDON_TUDO_DUBLADO` (opcional; adicione em **Environment**): `1`, o mesmo que `tudoDublado`.
4. No ViStream, remova o add-on de `127.0.0.1` e cole `https://SERVICO.onrender.com/CHAVE/manifest.json`.
5. O plano grátis dorme depois de ~15 min sem uso, e ao acordar o add-on lê o site de novo. Para não dormir,
   crie um monitor grátis (UptimeRobot ou cron-job.org) que chame `https://SERVICO.onrender.com/health` a cada
   5–10 min.

Sem a chave, quem chega de fora recebe 404. `https://SERVICO.onrender.com/CHAVE/site.json` mostra o que ele achou.

## Cada item da lista em JSON

| Campo | O que é |
|---|---|
| `titulo` | obrigatório; use o nome do filme, ou o código do episódio (`T1E2`) |
| `link` | obrigatório; magnet ou endereço http(s) de um `.torrent` |
| `imdb` | `"tt0063350"`; filmes e séries |
| `mal` / `kitsu` | número do anime no MyAnimeList ou no Kitsu |
| `temporada`, `episodio` | séries usam os dois; animes por `mal`/`kitsu`, só `episodio`; filmes, nenhum |
| `arquivo` | em pacotes, a posição do vídeo no torrent, a partir de 0 |
| `dublado` | `true` ou `false`; sem ele, vale o título ("Dublado", "Nacional", "Dual Audio PT-BR") |
| `tamanho`, `seeds` | opcionais: `"1.4 GB"`, `12` |

```json
{ "titulo": "Minha Série T1E2 1080p", "imdb": "tt1234567", "temporada": 1, "episodio": 2, "link": "https://seusite.com/ep2.torrent" }
{ "titulo": "Meu Anime 01 Dublado 1080p", "mal": 12345, "episodio": 1, "link": "magnet:?xt=urn:btih:…" }
```

# Leitor de torrent/magnet via XML com player — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página "Torrents" que lê feed XML, magnet e `.torrent` e toca o vídeo no app por meio de um ajudante local em Node.

**Architecture:** O app (estático) fala por HTTP com um ajudante em `127.0.0.1:8787`, que usa `webtorrent` para baixar e serve o arquivo com `Range`. Leitura de feed e magnet é código puro no navegador. O ajudante fica em `helper/`, fora do build do site.

**Tech Stack:** React 19, Vite, TypeScript, Vitest; Node (execução direta de `.ts`), `node:http`, `webtorrent` 3.

**Spec:** `docs/superpowers/specs/2026-12-21-leitor-torrent-design.md`

## Global Constraints

- Nenhuma operação git (sem commits): o usuário faz commit e push.
- Ajudante escuta só em `127.0.0.1`, porta `8787` (`ANIRADAR_PORT`).
- Origens permitidas: `http://localhost:5173`, `http://localhost:4173`, `http://127.0.0.1:5173`, `http://127.0.0.1:4173` + `ANIRADAR_ORIGINS` (separadas por vírgula).
- `/feed`: só `http`/`https`, até 5 MB, 15 s. `.torrent` por URL: até 2 MB, 15 s.
- Parada automática: 3 minutos (180000 ms) sem `GET /torrents/:hash` nem `/stream`.
- Um torrent por vez. Arquivos em `os.tmpdir()/aniradar-torrents`, apagados ao remover, ao encerrar e na partida.
- Nenhuma fonte embutida. Interface em português. `webtorrent` e `@types/node` em `devDependencies`.
- Imports dentro de `helper/` usam extensão `.ts` (o Node executa os arquivos direto).

## Review Focus

1. Magnet sem peers (metadados nunca chegam): a página mostra "Procurando peers…" e "Parar" funciona. → Task 5.
2. Torrent sem arquivo de vídeo: mensagem "Este torrent não tem arquivo de vídeo." → Task 5.
3. Navegador não decodifica o arquivo (evento `error` do `<video>`): aviso + "Abrir no cliente de torrent". → Task 5.
4. URL de feed que devolve HTML ou outra coisa: erro "Isso não parece um feed XML." → Task 1.
5. Ajudante cai durante a reprodução: a página mostra "O ajudante parou de responder." e o indicador muda para desligado. → Task 5.

---

### Task 1: `magnet.ts` e `feed.ts`

**Files:**
- Create: `src/lib/magnet.ts`, `src/lib/magnet.test.ts`, `src/lib/feed.ts`, `src/lib/feed.test.ts`

**Interfaces — Produces:**

```ts
// magnet.ts
export interface Magnet { infoHash: string; name?: string; trackers: string[] } // infoHash: 40 hex minúsculos
export function parseMagnet(text: string): Magnet | null   // aceita btih hex (40) e base32 (32); null se não for magnet btih válido
export function buildMagnet(infoHash: string, name?: string): string // `magnet:?xt=urn:btih:<hash>[&dn=<nome codificado>]`

// feed.ts
export interface FeedItem {
  id: string            // guid/id, senão magnet/torrentUrl
  title: string
  date?: string         // ISO
  size?: number         // bytes
  seeders?: number
  leechers?: number
  magnet?: string
  torrentUrl?: string   // pelo menos um dos dois existe
}
export interface Feed { title: string; items: FeedItem[] }
export function parseFeed(xml: string): Feed        // lança Error('Isso não parece um feed XML.')
export function parseSize(text: string): number | undefined // "1468006400", "1.4 GiB", "700 MB"
export function formatBytes(n: number): string      // "1,4 GB", "700 MB"
```

Regras de `parseFeed`: `DOMParser` (`text/xml`); erro se houver `parsererror` ou a raiz não for `rss`, `feed` ou `RDF`. Itens = `item` ou `entry`. Por item, pelo nome local do elemento (ignora namespace): `magnetURI` → magnet; `infoHash` → `buildMagnet(hash, título)` se não houver magnet; `enclosure[url]`, `link` (texto ou `href`) → magnet se começar com `magnet:`, `torrentUrl` se for `http(s)`; `seeders`, `leechers`; `size`/`contentLength`/`enclosure[length]`; `pubDate`/`updated`/`published`. Item sem magnet nem `torrentUrl` é descartado. Um `link` http só vira `torrentUrl` quando termina em `.torrent` ou vem de `enclosure` com `type="application/x-bittorrent"`.

- [ ] **Step 1: testes de `magnet`** — hex maiúsculo vira minúsculo; base32 `AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` → 40 zeros; lê `dn` e vários `tr`; `magnet:?xt=urn:sha1:x` → `null`; texto qualquer → `null`; `buildMagnet(h, 'A B')` contém `dn=A%20B` e `parseMagnet` dele devolve `h`.
- [ ] **Step 2: testes de `feed`** — RSS com `enclosure` `.torrent` + `length`; RSS com magnet em `<link>`; item só com `<x:infoHash>` + `<x:seeders>`; Atom com `<link href>`; item sem torrent é descartado; feed vazio → `items: []`; `'<html>'` e `'não é xml'` lançam "Isso não parece um feed XML."; `parseSize('1.5 GiB') === 1610612736`; `formatBytes(1610612736) === '1,5 GB'`.
- [ ] **Step 3:** `npx vitest run src/lib/magnet.test.ts src/lib/feed.test.ts` → FALHA (módulos não existem).
- [ ] **Step 4:** implementar os dois módulos.
- [ ] **Step 5:** mesmo comando → PASSA.

### Task 2: núcleo HTTP do ajudante (sem rede)

**Files:**
- Create: `helper/http.ts`, `helper/http.test.ts`, `helper/server.ts`, `helper/server.test.ts`, `helper/types.ts`
- Modify: `tsconfig.json` (`include` += `"helper"`, `types` += `"node"`, `allowImportingTsExtensions: true`), `package.json` (devDeps `@types/node`, `webtorrent`; script `"torrent": "node helper/main.ts"`)

**Interfaces — Produces:**

```ts
// types.ts
export interface TorrentFile { index: number; name: string; length: number; isVideo: boolean }
export interface TorrentInfo {
  infoHash: string; name: string; ready: boolean   // ready=false enquanto não há metadados (files: [])
  progress: number; numPeers: number; downloadSpeed: number; uploadSpeed: number
  files: TorrentFile[]
}
export interface Engine {
  add(input: string | Uint8Array): Promise<string>           // magnet ou bytes; devolve infoHash; remove o anterior
  info(infoHash: string): TorrentInfo | null
  open(infoHash: string, index: number, range?: { start: number; end: number }): { stream: NodeJS.ReadableStream; length: number; name: string } | null
  remove(infoHash: string): Promise<void>
  destroy(): Promise<void>
}

// http.ts
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'invalid' | null
export function isAllowed(req: { method: string; host?: string; origin?: string }, cfg: { port: number; origins: string[] }): boolean
export function isVideoFile(name: string): boolean   // mp4 m4v webm mkv mov avi ogv
export function contentType(name: string): string    // mkv → video/x-matroska etc.; padrão application/octet-stream
export const DEFAULT_ORIGINS: string[]

// server.ts
export interface ServerOptions {
  engine: Engine; port: number; origins: string[]
  idleMs?: number                                        // padrão 180000
  fetchBytes?: (url: string, maxBytes: number) => Promise<Uint8Array>  // padrão: fetch com limite e 15 s
}
export function createHelperServer(opts: ServerOptions): import('node:http').Server
```

Regras: `isAllowed` exige `host` igual a `127.0.0.1:<porta>` ou `localhost:<porta>`; `origin`, se presente, na lista; `POST`/`DELETE` exigem `origin`. `OPTIONS` responde 204 com `Access-Control-Allow-Origin`, `-Methods`, `-Headers: content-type` e `Access-Control-Allow-Private-Network: true`. Erros em JSON `{ error }` em português. `POST /torrents`: `application/json` com `magnet` (validar que começa com `magnet:?`) ou `url` (http/https, baixa via `fetchBytes` até 2 MB); qualquer outro content-type = bytes do `.torrent` (até 2 MB). `/stream`: 200 sem `Range`, 206 com `Content-Range`, 416 se inválido, `Accept-Ranges: bytes`. Temporizador de inatividade: reinicia a cada `GET /torrents/:hash` e `/stream`; ao estourar chama `engine.remove`.

- [ ] **Step 1: `http.test.ts`** — `parseRange(undefined,100)` → `null`; `'bytes=0-'` → `{0,99}`; `'bytes=10-19'` → `{10,19}`; `'bytes=-10'` → `{90,99}`; `'bytes=50-500'` → `{50,99}`; `'bytes=200-'` e `'abc'` → `'invalid'`. `isAllowed`: GET sem origin e host certo → true; host `evil.com` → false; origin fora da lista → false; POST sem origin → false; POST com `http://localhost:5173` → true.
- [ ] **Step 2: `server.test.ts`** (`// @vitest-environment node`, `Engine` falso em memória, servidor em porta 0) — `/status` 200; host errado 403; `POST {magnet}` devolve `infoHash`; `POST {magnet:'x'}` 400; `POST {url}` usa `fetchBytes` e repassa os bytes ao engine; `GET /torrents/desconhecido` 404; `/stream` com `Range: bytes=2-5` → 206, `Content-Range: bytes 2-5/10`, corpo certo; range inválido 416; `DELETE` chama `remove`; com `vi.useFakeTimers()`, 180000 ms sem consulta chamam `remove`, e uma consulta aos 100000 ms adia; `/feed?url=file:///x` 400; `/feed` devolve o texto de `fetchBytes`.
- [ ] **Step 3:** `npm install -D webtorrent @types/node`; rodar os testes → FALHA.
- [ ] **Step 4:** implementar `http.ts` e `server.ts`.
- [ ] **Step 5:** `npx vitest run helper` → PASSA; `npx tsc -b` sem erros.

### Task 3: motor `webtorrent` e `main.ts`

**Files:**
- Create: `helper/engine.ts`, `helper/main.ts`, `helper/webtorrent.d.ts` (declaração mínima do que for usado)
- Modify: `README.md`

**Interfaces:** Consumes `Engine`, `createHelperServer`, `DEFAULT_ORIGINS`. Produces `createWebTorrentEngine(dir: string): Engine`.

- [ ] **Step 1:** ler `node_modules/webtorrent/README.md`/`docs/api.md` e confirmar: `client.add(id, { path })`, eventos `infoHash`/`metadata`, `torrent.files[i].createReadStream({ start, end })`, `file.select()/deselect()`, `client.remove(id, { destroyStore: true })`, `client.destroy()`. Ajustar ao que a versão instalada oferecer.
- [ ] **Step 2:** implementar `engine.ts`: `add` remove o torrent atual, resolve com o `infoHash` assim que conhecido (sem esperar metadados); `info` devolve `ready: false` e `files: []` antes dos metadados; `open` desmarca os outros arquivos e seleciona o pedido.
- [ ] **Step 3:** implementar `main.ts`: lê `ANIRADAR_PORT`/`ANIRADAR_ORIGINS`; apaga e recria a pasta temporária; `listen(port, '127.0.0.1')`; `EADDRINUSE` → mensagem "A porta 8787 já está em uso (o ajudante já está aberto?)" e sai com código 1; `SIGINT`/`SIGTERM` → `engine.destroy()`, apaga a pasta, sai. Imprime o endereço e "Ctrl+C para encerrar".
- [ ] **Step 4:** verificação: `npm run torrent` em segundo plano; `curl http://127.0.0.1:8787/status` → 200; `POST` do magnet de um vídeo livre; `GET /torrents/<hash>` até `ready: true`; `curl -r 0-99` em `/stream/<hash>/<i>` → 206 com 100 bytes.
- [ ] **Step 5:** README: seção "Assistir torrents (ajudante local)" com Node 22+, `npm run torrent`, `ANIRADAR_ORIGINS`, aviso de upload e limites de formato.

### Task 4: cliente do ajudante e feeds salvos

**Files:**
- Create: `src/lib/helper.ts`, `src/lib/helper.test.ts`, `src/lib/feeds.ts`, `src/lib/feeds.test.ts`

**Interfaces — Produces:**

```ts
// helper.ts  (tipos TorrentInfo/TorrentFile reexportados de ../../helper/types.ts com `import type`)
export const HELPER_URL = 'http://127.0.0.1:8787'
export function helperOnline(): Promise<boolean>                 // nunca rejeita; tempo limite 1500 ms
export function fetchFeedText(url: string): Promise<string>
export function addTorrent(input: { magnet: string } | { url: string } | File): Promise<string>
export function torrentInfo(infoHash: string): Promise<TorrentInfo>
export function removeTorrent(infoHash: string): Promise<void>   // nunca rejeita
export function streamUrl(infoHash: string, index: number): string

// feeds.ts
export interface SavedFeed { url: string; title: string }
export const FEEDS_KEY = 'aniradar:feeds:v1'
export function loadFeeds(storage: Storage): SavedFeed[]         // tolera JSON inválido → []
export function addFeed(storage: Storage, feed: SavedFeed): SavedFeed[]   // sem duplicar url
export function removeFeed(storage: Storage, url: string): SavedFeed[]
```

Respostas não-2xx viram `Error` com o campo `error` do JSON.

- [ ] **Step 1:** testes com `vi.stubGlobal('fetch', …)`: `helperOnline` false quando `fetch` rejeita; `addTorrent({magnet})` manda JSON e devolve o hash; `addTorrent(File)` manda `application/x-bittorrent`; erro 400 vira `Error` com a mensagem do servidor. `feeds`: adicionar, não duplicar, remover, JSON inválido.
- [ ] **Step 2:** rodar → FALHA. **Step 3:** implementar. **Step 4:** rodar → PASSA.

### Task 5: página Torrents e player

**Files:**
- Create: `src/pages/Torrents.tsx`, `src/pages/Torrents.test.tsx`, `src/components/TorrentPlayer.tsx`, `src/components/TorrentPlayer.test.tsx`
- Modify: `src/App.tsx` (rota `/torrents`), `src/components/Nav.tsx` (`{ to: '/torrents', label: 'Torrents', icon: '⇩' }`), `src/styles.css`

**Interfaces:** Consumes tudo das Tasks 1 e 4. `TorrentPlayer` props: `{ infoHash: string; fallbackMagnet?: string; onStop: () => void }`.

Comportamento:
- Campo único: `magnet:` → toca; começa com `<` → `parseFeed`; senão URL → `fetchFeedText` (ajudante ligado) ou `fetch` direto; falha direta → "Este site não deixa o app ler o feed. Ligue o ajudante ou cole o XML aqui."
- Botão de arquivo: `.torrent` → `addTorrent(File)`; `.xml`/`.rss` → lê o texto.
- Indicador "Ajudante ligado/desligado", conferido ao abrir e a cada 5 s. Desligado: bloco explicando `npm run torrent`; itens mostram "Abrir no cliente de torrent" (`href` = magnet ou torrentUrl) no lugar de "▶ Assistir".
- Lista: título, `formatBytes`, seeds/leechers, data relativa; filtro por texto; segundo botão "Copiar magnet" ou "Copiar link do .torrent".
- "Salvar feed" aparece quando o feed veio de URL; feeds salvos viram chips com × para remover.
- `TorrentPlayer`: consulta `torrentInfo` a cada 1 s. `ready: false` → "Procurando peers…". Sem vídeo → "Este torrent não tem arquivo de vídeo." Escolhe o maior vídeo; `<select>` quando há mais de um. Barra: `NN% · N peers · X/s`. Erro do `<video>` → "O navegador não conseguiu tocar este arquivo (formato não suportado)." + link do cliente. Três consultas seguidas falhando → "O ajudante parou de responder." "Parar" e desmontar o componente chamam `removeTorrent`.
- Texto fixo sob o player: "O ajudante também envia pedaços do arquivo para outros peers enquanto baixa."

- [ ] **Step 1: testes** (`vi.mock('../lib/helper')`): colar XML lista os itens e filtra; XML ruim mostra "Isso não parece um feed XML."; ajudante desligado mostra o aviso e "Abrir no cliente de torrent"; clicar "▶ Assistir" chama `addTorrent({ magnet })`. Player: `ready:false` → "Procurando peers…"; sem vídeo → mensagem; com dois vídeos escolhe o maior e `<video>` aponta para `streamUrl`; evento `error` mostra o aviso; três falhas mostram "O ajudante parou de responder."; desmontar chama `removeTorrent`.
- [ ] **Step 2:** rodar → FALHA. **Step 3:** implementar página, player, rota, menu e CSS (reusar `.page`, `.btn`, `.chip`, `.player`, `.hint`, `.error-box`). **Step 4:** rodar → PASSA.

### Task 6: verificação final

- [ ] **Step 1:** `npm test` → tudo passa. `npm run build` → sem erros, e `dist/` não contém `webtorrent`.
- [ ] **Step 2:** `npm run torrent` + `npm run dev`; no navegador: colar um feed XML de teste, colar o magnet de um vídeo livre (Sintel ou Big Buck Bunny), conferir que toca, que o seek funciona, que "Parar" apaga a pasta temporária e que, com o ajudante desligado, a página mostra o aviso.

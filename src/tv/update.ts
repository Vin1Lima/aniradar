// Versão nova das telas da TV: procura no site do ViStream, baixa, confere e deixa pronta para o tv/start.js abrir.
import { sha256 } from './sha256'

/** O que o tv/start.js deixa para o app. */
export interface TvStart {
  /** versão que está aberta */
  version: string
  /** impressão digital do que só muda reinstalando pelo PC */
  shell: string
  /** esta TV não deixa rodar telas baixadas */
  blocked: boolean
  /** as telas abriram bem */
  ok(): void
}
declare global {
  interface Window {
    vistreamTv?: TvStart
  }
}

interface UpdateFile {
  name: string
  size: number
  sha256: string
}
export interface TvUpdate {
  version: string
  /** esta só entra instalando o pacote novo pelo PC */
  byPc: boolean
  shell: string
  js: UpdateFile
  css: UpdateFile
}
interface Saved {
  now?: { version: string; shell: string; tries: number }
  before?: Saved['now']
  /** não abriu nesta TV */
  bad?: string
  blocked?: boolean
}

const KEY = 'vistream:tv-update'
const MAX = 8 * 1024 * 1024
// no PC, o servidor de teste entrega a versão de teste
const base = () => (/^https?:$/.test(location.protocol) ? `${location.origin}/update/` : 'https://vin1lima.github.io/aniradar/tv/')

function read(): Saved {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved | null) ?? {}
  } catch {
    return {}
  }
}

function newer(a: string, b: string): boolean {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

async function get(name: string, ms: number): Promise<Response> {
  const res = await fetch(base() + name, { signal: AbortSignal.timeout(ms) })
  if (!res.ok) throw new Error(`resposta ${res.status}`)
  return res
}

const isFile = (f: UpdateFile | undefined, ext: string): f is UpdateFile =>
  !!f && new RegExp(`^app-[0-9a-f]{8,64}\\.${ext}$`).test(f.name) && f.size > 0 && f.size <= MAX && /^[0-9a-f]{64}$/.test(f.sha256)

/** A versão nova, se houver. Rejeita quando não dá para saber (sem internet, site fora do ar). */
export async function findUpdate(): Promise<TvUpdate | null> {
  const here = window.vistreamTv
  if (!here) return null
  const data = (await (await get(`update.json?${Date.now()}`, 15_000)).json()) as Partial<TvUpdate>
  const { version, shell, js, css } = data
  if (!version || !/^\d+\.\d+\.\d+$/.test(version) || !shell || !isFile(js, 'js') || !isFile(css, 'css')) throw new Error('aviso de versão estragado')
  if (!newer(version, here.version) || read().bad === version) return null
  return { version, shell, js, css, byPc: here.blocked || shell !== here.shell }
}

async function download(f: UpdateFile): Promise<string> {
  const bytes = new Uint8Array(await (await get(f.name, 120_000)).arrayBuffer())
  if (bytes.length !== f.size || sha256(bytes) !== f.sha256) throw new Error('arquivo diferente do publicado')
  return new TextDecoder('utf-8').decode(bytes)
}

/** Guarda a nova e a que está aberta; as mais velhas saem. */
function store(version: string, code: { js: string; css: string }, keep?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ask = indexedDB.open('vistream-tv', 1)
    ask.onupgradeneeded = () => ask.result.createObjectStore('code')
    ask.onerror = () => reject(ask.error)
    ask.onsuccess = () => {
      const db = ask.result
      const work = db.transaction('code', 'readwrite')
      const codes = work.objectStore('code')
      const all = codes.openKeyCursor()
      all.onsuccess = () => {
        const at = all.result
        if (!at) return void codes.put(code, version)
        if (at.key !== version && at.key !== keep) codes.delete(at.key)
        at.continue()
      }
      const fail = () => {
        db.close()
        reject(work.error)
      }
      work.onerror = fail
      work.onabort = fail
      work.oncomplete = () => {
        db.close()
        resolve()
      }
    }
  })
}

/** Baixa e deixa pronta: quem chamou reabre o app. Rejeita com um aviso para a tela. */
export async function installUpdate(update: TvUpdate): Promise<void> {
  let code: { js: string; css: string }
  try {
    const [js, css] = await Promise.all([download(update.js), download(update.css)])
    code = { js, css }
  } catch {
    throw new Error('O download não terminou. Confira a internet da TV e tente de novo.')
  }
  try {
    const saved = read()
    const open = saved.now?.version === window.vistreamTv?.version ? saved.now : undefined
    await store(update.version, code, open?.version)
    const next: Saved = { ...saved, now: { version: update.version, shell: update.shell, tries: 0 }, before: open }
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    throw new Error('A TV não conseguiu guardar a versão nova. Ela pode estar sem espaço.')
  }
}

// Os dois programas que vão dentro do instalador do Windows: o mpv, que toca o vídeo, e o cloudflared, que abre a
// sala do Discord. Só entram os arquivos exatos que foram testados: para trocar de versão, teste a nova e mude os
// números aqui e em licencas/LEIA-ME.txt.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const PROGRAMS = [
  {
    file: 'mpv.exe',
    sha256: 'b35a85247f6fec859d1d8d5db433e36d1a53daddd52d394353658e78ec3c9454',
    // o mpv 0.42.0 do shinchiro, no instalador que o winget usa (shinchiro.mpv)
    url: 'https://github.com/0GMou/mpv2winget/releases/download/v0.42.0/mpv_installer_x64.exe',
    setup: { sha256: '8b667a322e88d08b8621c5c920aa27fa13f65ca21196aa89a7811db1c52494aa' },
    installed: ['C:\\Program Files\\MPV Player\\mpv.exe'],
  },
  {
    file: 'cloudflared.exe',
    sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264',
    url: 'https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe',
    installed: ['C:\\Program Files (x86)\\cloudflared\\cloudflared.exe'],
  },
]

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const matches = (file, hash) => readFile(file).then((data) => sha256(data) === hash, () => false)

async function fetchFile(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: resposta ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

/** Abre o instalador sem telas, numa pasta temporária. Só no GitHub: num PC de verdade ele mexeria no mpv da pessoa. */
async function runSetup(setup, to) {
  if (!process.env.CI) throw new Error('Falta o mpv neste PC. Instale com: winget install shinchiro.mpv')
  await new Promise((resolve, reject) => {
    const proc = spawn(setup, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', `/DIR=${to}`], { timeout: 180_000 })
    proc.on('error', reject)
    proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`O instalador do mpv saiu com ${code}`))))
  })
}

/** Deixa o programa em [out], idêntico ao conferido: o que já está lá, o instalado neste PC ou o baixado. */
export async function prepare(program, out, { download = fetchFile, unpack = runSetup } = {}) {
  const target = path.join(out, program.file)
  if (await matches(target, program.sha256)) return
  await mkdir(out, { recursive: true })
  for (const file of program.installed) {
    if (await matches(file, program.sha256)) return copyFile(file, target)
  }
  const data = await download(program.url)
  const wanted = program.setup?.sha256 ?? program.sha256
  if (sha256(data) !== wanted) throw new Error(`${program.file}: o arquivo baixado não é o que foi conferido`)
  const temp = await mkdtemp(path.join(tmpdir(), 'vistream-programas-'))
  try {
    let found = path.join(temp, program.file)
    if (program.setup) {
      const setup = path.join(temp, 'instalador.exe')
      await writeFile(setup, data)
      await unpack(setup, path.join(temp, 'instalado'))
      found = path.join(temp, 'instalado', program.file)
      if (!(await matches(found, program.sha256))) throw new Error(`${program.file}: o instalador trouxe outro arquivo`)
    } else {
      await writeFile(found, data)
    }
    // o nome final só aparece com o arquivo completo
    await copyFile(found, `${target}.parte`)
    await rename(`${target}.parte`, target)
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const program of PROGRAMS) {
    await prepare(program, 'programas')
    console.log(`${program.file}: pronto`)
  }
}

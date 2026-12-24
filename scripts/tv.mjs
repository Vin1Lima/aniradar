// Gera o ViStream das TVs Samsung: `npm run build:tv`.
// Com `--web <pasta>`, só os arquivos que as TVs instaladas baixam para se atualizar (vão para o GitHub Pages).
// Sai a pasta dist-tv/ e o pacote release/ViStream-TV-<versão>.wgt, ainda sem assinatura (cada TV exige a do dono).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { transformAsync } from '@babel/core'
import { minify } from 'terser'
import { build } from 'vite'
import { buildService } from './tv-service.mjs'

const OUT = 'dist-tv'
/** o navegador das TVs de 2017 */
const TARGET = { chrome: '47' }

/** O .env.local com o endereço das contas fica na pasta principal, também quando isto roda numa cópia (worktree). */
function envDir() {
  if (fs.existsSync('.env.local')) return process.cwd()
  try {
    return path.dirname(path.resolve(execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim()))
  } catch {
    return process.cwd()
  }
}

/**
 * O react-router traz um import() que só o modo de servidor dele usa. As TVs antigas nem leem um arquivo com
 * essa palavra, então ela sai (quem a chamasse receberia um erro comum).
 */
const noDynamicImport = ({ template }) => ({
  visitor: {
    CallExpression(at) {
      if (at.node.callee.type === 'Import') at.replaceWith(template.expression.ast`Promise.reject(new Error("import() não existe na TV"))`)
    },
    ImportExpression(at) {
      at.replaceWith(template.expression.ast`Promise.reject(new Error("import() não existe na TV"))`)
    },
  },
})

/** As telas: um JavaScript só, que o navegador de 2015 entende, com o CSS e as letras. */
export async function buildApp() {
  const out = await build({
    configFile: false,
    logLevel: 'warn',
    base: './',
    publicDir: false,
    envDir: envDir(),
    oxc: { jsx: { runtime: 'automatic' } },
    build: {
      write: false,
      minify: false,
      cssMinify: false,
      cssCodeSplit: false,
      modulePreload: false,
      assetsInlineLimit: 0,
      target: 'esnext',
      rollupOptions: {
        input: 'src/tv/main.tsx',
        output: {
          format: 'iife',
          codeSplitting: false,
          entryFileNames: 'app.js',
          assetFileNames: ({ names }) => (names[0]?.endsWith('.css') ? 'app.css' : '[name][extname]'),
        },
      },
    },
  })
  const files = {}
  for (const o of (Array.isArray(out) ? out[0] : out).output) files[o.fileName] = o.type === 'chunk' ? o.code : o.source
  const { code } = await transformAsync(files['app.js'], {
    babelrc: false,
    configFile: false,
    sourceType: 'script',
    compact: false,
    plugins: [noDynamicImport],
    presets: [['@babel/preset-env', { targets: TARGET, modules: false, forceAllTransforms: true }]],
  })
  files['app.js'] = (await minify(code, { ecma: 5, safari10: true })).code
  return files
}

/** Um .zip simples (o .wgt é isso), sem precisar de mais uma biblioteca. */
export function zip(files) {
  const parts = []
  const index = []
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content)
    const packed = zlib.deflateRawSync(data, { level: 9 })
    const label = Buffer.from(name)
    const head = Buffer.alloc(26)
    head.writeUInt16LE(20, 0)
    head.writeUInt16LE(0x0800, 2) // nomes em UTF-8
    head.writeUInt16LE(8, 4)
    head.writeUInt16LE(0, 6)
    head.writeUInt16LE(0x5b98, 8) // data fixa: o mesmo código gera o mesmo pacote
    head.writeUInt32LE(zlib.crc32(data), 10)
    head.writeUInt32LE(packed.length, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt16LE(label.length, 22)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    parts.push(Buffer.from('PK\x03\x04'), head, label, packed)
    index.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), head, tail, label)
    at += 4 + head.length + label.length + packed.length
  }
  const directory = Buffer.concat(index)
  const end = Buffer.alloc(18)
  const count = Object.keys(files).length
  end.writeUInt16LE(count, 4)
  end.writeUInt16LE(count, 6)
  end.writeUInt32LE(directory.length, 8)
  end.writeUInt32LE(at, 12)
  return Buffer.concat([...parts, directory, Buffer.from('PK\x05\x06'), end])
}

const sha = (data) => createHash('sha256').update(data).digest('hex')
/** igual no Windows e no Linux, para a impressão digital também ser */
const readText = (name) => fs.readFileSync(name, 'utf8').replace(/\r\n/g, '\n')

/** O que a TV baixa: as telas e um aviso com a versão e a impressão digital de cada arquivo. */
export function webFiles({ version, shell, files }) {
  const out = {}
  const add = (ext) => {
    const data = Buffer.from(files[`app.${ext}`])
    const hash = sha(data)
    const name = `app-${hash.slice(0, 16)}.${ext}`
    out[name] = data
    return { name, size: data.length, sha256: hash }
  }
  const update = { version, shell, js: add('js'), css: add('css') }
  out['update.json'] = JSON.stringify(update)
  return out
}

export async function buildTv() {
  const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  // sempre o React de produção, também quando quem chama são os testes
  process.env.NODE_ENV = 'production'
  const [app, bundle] = await Promise.all([buildApp(), buildService()])
  const service = (await minify(bundle, { ecma: 5, mangle: false, compress: false })).code
  const config = readText('tv/config.xml')
  const page = readText('tv/index.html')
  const start = readText('tv/start.js')
  const letters = Object.keys(app).filter((n) => n.endsWith('.woff2')).sort()
  // muda quando muda algo que a TV não consegue trocar sozinha
  const shell = sha([service, config, page, start, ...letters.map((n) => n + sha(app[n]))].join('\n')).slice(0, 16)
  return {
    version,
    shell,
    files: {
      'config.xml': config.replace('version="0.0.0"', `version="${version}"`),
      'index.html': page,
      'start.js': start.replace('__VERSION__', version).replace('__SHELL__', shell),
      ...app,
      'service.js': service,
      'icon.png': fs.readFileSync('public/icon-512.png'),
      'icon.svg': fs.readFileSync('public/icon.svg'),
    },
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const built = await buildTv()
  const { version, files } = built
  const web = process.argv.indexOf('--web')
  if (web > 0) {
    const to = process.argv[web + 1]
    fs.mkdirSync(to, { recursive: true })
    for (const [name, content] of Object.entries(webFiles(built))) fs.writeFileSync(path.join(to, name), content)
    console.log(`Telas da TV ${version} em ${to}`)
    process.exit(0)
  }
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })
  fs.mkdirSync('release', { recursive: true })
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), content)
  const wgt = path.join('release', `ViStream-TV-${version}.wgt`)
  fs.writeFileSync(wgt, zip(files))
  for (const f of [...Object.keys(files).map((n) => path.join(OUT, n)), wgt]) console.log(`${(fs.statSync(f).size / 1024).toFixed(0).padStart(6)} KB  ${f}`)
}

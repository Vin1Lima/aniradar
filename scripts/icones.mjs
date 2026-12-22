// Gera todos os ícones do ViStream a partir de um desenho só: `npm run icones`.
// Mudou a logo? Mude aqui, rode e guarde no git os arquivos gerados.
import { app, BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const FUNDO = '#1b6b80'
const CREME = '#fff6e3'
const AMARELO = '#ffc94d'
// o V e o botão de play, numa área de 512 x 512
const V = { d: 'M92 150L256 404L420 150', cor: CREME, traco: 84, cheio: false }
const PLAY = { d: 'M216 92V188L302 140Z', cor: AMARELO, traco: 28, cheio: true }
const FORMAS = [V, PLAY]

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const gravar = (arquivo, dados) => {
  const destino = path.join(raiz, arquivo)
  mkdirSync(path.dirname(destino), { recursive: true })
  writeFileSync(destino, dados)
  console.log(arquivo)
}

const desenho = FORMAS.map(
  (f) =>
    `<path d="${f.d}" fill="${f.cheio ? f.cor : 'none'}" stroke="${f.cor}" stroke-width="${f.traco}" stroke-linecap="round" stroke-linejoin="round"/>`,
).join('\n  ')
/** canto: raio do fundo. escala: tamanho do desenho em volta do centro. */
const svg = (canto, escala = 1) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${canto}" fill="${FUNDO}"/>
  ${escala === 1 ? desenho : `<g transform="translate(256 256) scale(${escala}) translate(-256 -256)">${desenho}</g>`}
</svg>
`

/** Desenho em XML do Android. cor: uma cor só para tudo (ícone temático e notificação). */
function vetor(tamanho, escala, x, y, cor) {
  const formas = FORMAS.map(
    (f) => `        <path
            android:pathData="${f.d}"
            android:fillColor="${f.cheio ? (cor ?? f.cor) : '#00000000'}"
            android:strokeColor="${cor ?? f.cor}"
            android:strokeWidth="${f.traco}"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />`,
  ).join('\n')
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- gerado por scripts/icones.mjs -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${tamanho}dp"
    android:height="${tamanho}dp"
    android:viewportWidth="${tamanho}"
    android:viewportHeight="${tamanho}">
    <group
        android:scaleX="${escala}"
        android:scaleY="${escala}"
        android:translateX="${x}"
        android:translateY="${y}">
${formas}
    </group>
</vector>
`
}

const RES = 'android/app/src/main/res'
gravar('public/icon.svg', svg(112))
// o Android corta as bordas em círculo ou quadrado: o desenho fica dentro dos 66dp do meio
const frente = [108, 0.1265625, 21.6, 21.6]
gravar(`${RES}/drawable/ic_launcher_foreground.xml`, vetor(...frente))
gravar(`${RES}/drawable/ic_launcher_monochrome.xml`, vetor(...frente, '#FFFFFFFF'))
gravar(`${RES}/drawable/ic_stat_vistream.xml`, vetor(24, 0.0534, -1.67, -1.99, '#FFFFFFFF'))
gravar(
  `${RES}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>
<!-- gerado por scripts/icones.mjs -->
<resources>
    <color name="ic_launcher_background">${FUNDO}</color>
</resources>
`,
)

const imagens = [
  ['build/icon.png', 1024, svg(112)],
  ['public/icon-192.png', 192, svg(112)],
  ['public/icon-512.png', 512, svg(112)],
  ['public/icon-maskable-512.png', 512, svg(0, 0.86)],
]
app.whenReady().then(async () => {
  try {
    const w = new BrowserWindow({ show: false })
    await w.loadURL('about:blank')
    for (const [arquivo, lado, fonte] of imagens) {
      const url = await w.webContents.executeJavaScript(`(async () => {
        const img = new Image()
        img.src = 'data:image/svg+xml,' + ${JSON.stringify(encodeURIComponent(fonte))}
        await img.decode()
        const c = Object.assign(document.createElement('canvas'), { width: ${lado}, height: ${lado} })
        c.getContext('2d').drawImage(img, 0, 0, ${lado}, ${lado})
        return c.toDataURL('image/png')
      })()`)
      gravar(arquivo, Buffer.from(url.split(',')[1], 'base64'))
    }
    app.exit(0)
  } catch (e) {
    console.error(e)
    app.exit(1)
  }
})

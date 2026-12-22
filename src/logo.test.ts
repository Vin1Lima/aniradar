import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// O desenho da logo mora em public/icon.svg; os outros arquivos saem dele (npm run icones).
const RES = 'android/app/src/main/res'
const read = (p: string) => readFileSync(p, 'utf8')
const paths = [...read('public/icon.svg').matchAll(/ d="([^"]+)"/g)].map((m) => m[1])

/** largura e altura escritas no começo de um PNG */
function pngSize(p: string) {
  const b = readFileSync(p)
  expect(b.subarray(1, 4).toString()).toBe('PNG')
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

test('o ícone, a abertura e a notificação do Android usam o mesmo desenho do site', () => {
  expect(paths).toHaveLength(2)
  for (const f of ['ic_launcher_foreground', 'ic_launcher_monochrome', 'ic_stat_vistream']) {
    const xml = read(`${RES}/drawable/${f}.xml`)
    for (const d of paths) expect(xml, f).toContain(`android:pathData="${d}"`)
  }
})

test('o Android não usa mais os ícones de modelo do Capacitor', () => {
  const launcher = read(`${RES}/mipmap-anydpi-v26/ic_launcher.xml`)
  expect(launcher).toContain('@drawable/ic_launcher_foreground')
  expect(launcher).toContain('@drawable/ic_launcher_monochrome')
  expect(existsSync(`${RES}/mipmap-xxhdpi/ic_launcher.png`)).toBe(false)
  expect(existsSync(`${RES}/drawable/splash.png`)).toBe(false)
  expect(read(`${RES}/values/styles.xml`)).toContain('windowSplashScreenAnimatedIcon')
})

test('o app do PC e o site instalado têm imagens no tamanho certo', () => {
  expect(pngSize('build/icon.png')).toEqual([1024, 1024])
  expect(pngSize('public/icon-192.png')).toEqual([192, 192])
  expect(pngSize('public/icon-512.png')).toEqual([512, 512])
  expect(pngSize('public/icon-maskable-512.png')).toEqual([512, 512])
})

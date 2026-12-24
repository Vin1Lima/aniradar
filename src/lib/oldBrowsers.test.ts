// As TVs de 2017 e 2018 têm navegador de 2015 e 2017: "olhar para trás" numa expressão regular derruba o app ao abrir.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? sources(join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(dir, f.name)] : [],
  )
}

it('nenhuma expressão regular olha para trás', () => {
  expect(sources('src').filter((f) => /\(\?<[=!]/.test(readFileSync(f, 'utf8')))).toEqual([])
})

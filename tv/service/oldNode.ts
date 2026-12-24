// As TVs de 2019 e 2020 rodam o Node 4.4, anterior a Buffer.alloc, a um Buffer.from que preste e a includes.
// Precisa ser o primeiro import do serviço: as bibliotecas usam essas funções ao carregar.
import { Writable } from 'stream'

type OldBuffer = { new (v: unknown, enc?: string): Buffer; alloc?: unknown; allocUnsafe?: unknown; from: unknown }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function patchBuffer(B: OldBuffer): void {
  if (typeof B.alloc === 'function') return
  // o "from" que o Buffer herda ali é só de leitura: atribuir (B.from = …) não muda nada e não avisa
  const set = (name: string, value: unknown) => Object.defineProperty(B, name, { configurable: true, writable: true, value })
  set('alloc', function (size: number, fill?: string | number) {
    const b = new B(size)
    b.fill((fill === undefined ? 0 : fill) as any)
    return b
  })
  set('allocUnsafe', function (size: number) {
    return new B(size)
  })
  set('from', function (value: unknown, enc?: string) {
    if (typeof value === 'number') throw new TypeError('"value" não pode ser um número')
    return typeof value === 'string' ? new B(value, enc) : new B(value)
  })
}

patchBuffer(Buffer as unknown as OldBuffer)

// O serviço roda sem terminal: em algumas TVs só abrir a saída de texto já dá erro, e as bibliotecas abrem ao carregar.
for (const name of ['stdout', 'stderr'] as const) {
  let ok = false
  try {
    ok = !!process[name]
  } catch {
    // sem saída de texto
  }
  if (!ok) Object.defineProperty(process, name, { configurable: true, value: new Writable({ write: (_data, _enc, done) => done() }) })
}

const A = Array.prototype as unknown as { includes?: unknown }
if (!A.includes) {
  Object.defineProperty(A, 'includes', {
    configurable: true,
    writable: true,
    value: function (this: unknown[], item: unknown) {
      return this.indexOf(item) >= 0
    },
  })
}
const S = String.prototype as unknown as { padStart?: unknown }
if (!S.padStart) {
  Object.defineProperty(S, 'padStart', {
    configurable: true,
    writable: true,
    value: function (this: string, length: number, fill = ' ') {
      let s = String(this)
      while (s.length < length) s = fill + s
      return s
    },
  })
}

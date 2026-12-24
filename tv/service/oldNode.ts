// As TVs de 2019 e 2020 rodam o Node 4.4, anterior a Buffer.alloc e a um Buffer.from que preste.
// Precisa ser o primeiro import do serviço: as bibliotecas usam essas funções ao carregar.
type OldBuffer = { new (v: unknown, enc?: string): Buffer; alloc?: unknown; allocUnsafe?: unknown; from: unknown }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function patchBuffer(B: OldBuffer): void {
  if (typeof B.alloc === 'function') return
  B.alloc = function (size: number, fill?: string | number) {
    const b = new B(size)
    b.fill((fill === undefined ? 0 : fill) as any)
    return b
  }
  B.allocUnsafe = function (size: number) {
    return new B(size)
  }
  B.from = function (value: unknown, enc?: string) {
    if (typeof value === 'number') throw new TypeError('"value" não pode ser um número')
    return typeof value === 'string' ? new B(value, enc) : new B(value)
  }
}

patchBuffer(Buffer as unknown as OldBuffer)

// SHA-256 em JavaScript: nas TVs antigas não dá para contar com o do navegador (crypto.subtle).
const K: number[] = []
const H: number[] = []
for (let n = 2; K.length < 64; n++) {
  let prime = true
  for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false
  if (!prime) continue
  const bits = (x: number) => ((x - Math.floor(x)) * 0x100000000) | 0
  if (H.length < 8) H.push(bits(Math.pow(n, 1 / 2)))
  K.push(bits(Math.pow(n, 1 / 3)))
}

export function sha256(data: Uint8Array): string {
  const size = data.length
  const full = new Uint8Array(((size + 8) >> 6) * 64 + 64)
  full.set(data)
  full[size] = 0x80
  const view = new DataView(full.buffer)
  view.setUint32(full.length - 8, Math.floor(size / 0x20000000))
  view.setUint32(full.length - 4, (size << 3) >>> 0)
  const h = H.slice()
  const w = new Int32Array(64)
  for (let at = 0; at < full.length; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = view.getInt32(at + i * 4)
      else {
        const a = w[i - 15]
        const b = w[i - 2]
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0
      }
    }
    let [a, b, c, d, e, f, g, x] = h
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const t1 = (x + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0
      x = g
      g = f
      f = e
      e = (d + t1) | 0
      d = c
      c = b
      b = a
      a = (t1 + t2) | 0
    }
    ;[a, b, c, d, e, f, g, x].forEach((v, i) => (h[i] = (h[i] + v) | 0))
  }
  return h.map((v) => ('0000000' + (v >>> 0).toString(16)).slice(-8)).join('')
}

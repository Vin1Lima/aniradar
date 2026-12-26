export interface Program {
  file: string
  sha256: string
  url: string
  /** o endereço é de um instalador que traz o programa dentro */
  setup?: { sha256: string }
  /** onde o programa costuma estar neste PC */
  installed: string[]
}
export const PROGRAMS: Program[]
export function prepare(
  program: Program,
  out: string,
  deps?: { download?: (url: string) => Promise<Buffer>; unpack?: (setup: string, to: string) => Promise<void> },
): Promise<void>

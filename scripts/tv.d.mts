export interface BuiltTv {
  version: string
  shell: string
  files: Record<string, string | Uint8Array>
}
export function buildTv(): Promise<BuiltTv>
export function webFiles(built: BuiltTv): Record<string, string | Uint8Array>
export function zip(files: Record<string, string | Uint8Array>): Buffer

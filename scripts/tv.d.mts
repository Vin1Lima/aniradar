export function buildTv(): Promise<{ version: string; files: Record<string, string | Uint8Array> }>
export function zip(files: Record<string, string | Uint8Array>): Buffer

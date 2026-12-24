// IndexedDB mínimo para os testes: uma gaveta só, com o que o app da TV usa.
type Req = { result?: unknown; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void }

export function fakeIdb(data = new Map<string, unknown>()) {
  const later = (fn: () => void) => void Promise.resolve().then(fn)
  const answer = (result: unknown) => {
    const r: Req = { result }
    later(() => r.onsuccess?.())
    return r
  }
  const db = {
    createObjectStore: () => {},
    close: () => {},
    transaction() {
      const work: { oncomplete?: () => void; objectStore(): unknown } = {
        objectStore: () => ({
          get: (key: string) => answer(data.get(key)),
          put: (value: unknown, key: string) => {
            data.set(key, value)
            later(() => work.oncomplete?.())
          },
          delete: (key: string) => void data.delete(key),
          openKeyCursor() {
            const keys = [...data.keys()]
            const r: Req = {}
            const step = () => {
              const key = keys.shift()
              r.result = key === undefined ? null : { key, continue: () => later(step) }
              r.onsuccess?.()
            }
            later(step)
            return r
          },
        }),
      }
      return work
    },
  }
  return { data, indexedDB: { open: () => answer(db) } as unknown as IDBFactory }
}

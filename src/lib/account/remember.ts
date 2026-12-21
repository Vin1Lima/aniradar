// "Manter conectado": com ele, a sessão fica no localStorage e o app abre já logado.
// Sem ele, fica no sessionStorage, que some quando o app (ou a aba do site) é fechado.

export const REMEMBER_KEY = 'vistream:remember:v1'

export function remembers(storage: Storage = localStorage): boolean {
  return storage.getItem(REMEMBER_KEY) !== '0'
}

export function setRemember(on: boolean, storage: Storage = localStorage) {
  storage.setItem(REMEMBER_KEY, on ? '1' : '0')
}

/** Armazenamento da sessão do Supabase que segue a escolha de "Manter conectado". */
export function authStorage(local: () => Storage = () => localStorage, temp: () => Storage = () => sessionStorage) {
  return {
    getItem(key: string): string | null {
      return temp().getItem(key) ?? local().getItem(key)
    },
    setItem(key: string, value: string) {
      if (remembers(local())) {
        local().setItem(key, value)
        temp().removeItem(key)
      } else {
        temp().setItem(key, value)
        local().removeItem(key)
      }
    },
    removeItem(key: string) {
      local().removeItem(key)
      temp().removeItem(key)
    },
  }
}

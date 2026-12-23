// Configuração do add-on: meu-addon/config.json e, por cima dele, as variáveis do servidor (Render…).

export interface Config {
  linkDoSite?: string
  nome?: string
  linkDaLista?: string
  soDublados?: boolean
  tudoDublado?: boolean
  maximoDePaginas?: number
  apelidos?: Record<string, string>
}

export interface Settings extends Config {
  host: string
  port: number
  /** chave secreta do endereço, para quem chega de fora deste computador */
  key?: string
}

export const LOCAL_PORT = 7020
const KEY_MIN = 16

/** Junta as duas fontes; dá erro, em palavras simples, se algo impede o add-on de abrir. */
export function readSettings(config: Config, env: Record<string, string | undefined>): Settings {
  const of = (name: string) => env[`MEU_ADDON_${name}`]?.trim() || undefined
  const all = of('TUDO_DUBLADO')
  const settings: Settings = {
    ...config,
    linkDoSite: of('SITE') ?? config.linkDoSite?.trim(),
    linkDaLista: config.linkDaLista?.trim(),
    nome: of('NOME') ?? config.nome?.trim(),
    ...(all ? { tudoDublado: /^(?:1|true|sim)$/i.test(all) } : {}),
    host: of('HOST') ?? '127.0.0.1',
    // os serviços de hospedagem dizem a porta em PORT
    port: Number(of('PORT') ?? env.PORT) || LOCAL_PORT,
    key: of('KEY'),
  }
  for (const [field, name] of [['linkDoSite', '"linkDoSite" (ou MEU_ADDON_SITE)'], ['linkDaLista', '"linkDaLista"']] as const) {
    const value = settings[field]
    if (value && !(/^https?:\/\//i.test(value) && URL.canParse(value))) throw new Error(`${name} precisa ser um endereço que começa com http:// ou https://`)
  }
  // "/", "+", "=" e espaços quebram o endereço https://…/CHAVE/manifest.json
  if (settings.key && !/^[\w-]+$/.test(settings.key)) throw new Error('MEU_ADDON_KEY só pode ter letras, números, "-" e "_".')
  const local = ['127.0.0.1', 'localhost', '::1'].includes(settings.host)
  if (!local && (settings.key?.length ?? 0) < KEY_MIN) {
    throw new Error(`Para abrir o add-on fora deste computador, defina MEU_ADDON_KEY com uma chave secreta de pelo menos ${KEY_MIN} caracteres.`)
  }
  return settings
}

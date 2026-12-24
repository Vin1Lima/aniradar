// Fontes em português das extensões do Aniyomi, só no app de Android: o app ajudante "ViStream
// Extensões" baixa, confere e roda; aqui só se pede a lista e o que instalar ou remover.
import { desktop } from './desktop'

/** O app ajudante no celular (ExtensionsApp.kt). */
export interface ExtensionsAppState {
  /** unsupported: Android antigo demais; outdated: funciona, mas este ViStream traz um mais novo */
  status: 'unsupported' | 'missing' | 'outdated' | 'ready' | 'downloading' | 'installing'
  percent?: number
  error?: string
}

export interface ExtensionSource {
  pkg: string
  nome: string
  versao: string
  /** o repositório marca como +18 a fonte que pode ter esse conteúdo, mesmo que não seja só disso */
  adulto: boolean
  instalada: boolean
  atualizar: boolean
  /** por que a fonte instalada não abriu */
  erro?: string
}

export interface SourceList {
  /** a lista do repositório não veio: só as instaladas aparecem */
  aviso?: string
  fontes: ExtensionSource[]
}

async function ask(path: string, method: string, timeoutMs: number): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(`${desktop()?.helperUrl}/ext/fontes${path}`, { method, signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new Error('demorou demais para responder')
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null
  if (!res.ok) throw new Error(data?.error || `erro ${res.status}`)
  return data
}

export const listSources = () => ask('', 'GET', 70_000) as Promise<SourceList>
/** instalar também serve para atualizar */
export const installSource = (pkg: string) => ask(`/${pkg}`, 'POST', 150_000)
export const removeSource = (pkg: string) => ask(`/${pkg}`, 'DELETE', 15_000)

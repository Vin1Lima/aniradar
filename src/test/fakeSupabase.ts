// Cliente do Supabase de mentira para os testes de tela: login em memória e banco vazio.

import type { SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'

interface FakeUser {
  id: string
  email: string
  user_metadata: { name?: string }
}

export function fakeSupabase(
  opts: { user?: FakeUser | null; confirm?: boolean; password?: string; sessionError?: unknown } = {},
) {
  let session: { user: FakeUser } | null = opts.user ? { user: opts.user } : null
  const listeners = new Set<(event: string, s: typeof session) => void>()
  const emit = (event: string) => listeners.forEach((l) => l(event, session))
  const password = opts.password ?? 'segredo123'
  const defaults = { data: [] as { kind: string; data: unknown }[] }

  const query = (rows: () => unknown[]) => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: null, error: null }),
      upsert: async () => ({ error: null }),
      then: (ok: (v: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: rows(), error: null }).then(ok),
    }
    return q
  }

  const auth = {
    onAuthStateChange: vi.fn((cb: (event: string, s: typeof session) => void) => {
      listeners.add(cb)
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }
    }),
    storageKey: 'sb-teste-auth-token',
    getSession: vi.fn(async () =>
      opts.sessionError ? { data: { session: null }, error: opts.sessionError } : { data: { session }, error: null },
    ),
    setSession: vi.fn(async () => ({ error: null })),
    signInWithPassword: vi.fn(async ({ email, password: p }: { email: string; password: string }) => {
      if (p !== password) return { error: { code: 'invalid_credentials', message: 'Invalid login credentials' } }
      session = { user: { id: 'u1', email, user_metadata: { name: 'Vini' } } }
      emit('SIGNED_IN')
      return { error: null }
    }),
    signUp: vi.fn(async ({ email, options }: { email: string; options: { data: { name: string } } }) => {
      if (opts.confirm) return { data: { session: null }, error: null }
      session = { user: { id: 'u2', email, user_metadata: { name: options.data.name } } }
      emit('SIGNED_IN')
      return { data: { session }, error: null }
    }),
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
    updateUser: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {
      session = null
      emit('SIGNED_OUT')
      return { error: null }
    }),
  }

  const client = {
    auth,
    from: vi.fn((table: string) => query(() => (table === 'defaults' ? defaults.data : []))),
    rpc: vi.fn(async () => ({ data: true, error: null })),
  }
  return { client: client as unknown as SupabaseClient, auth, defaults }
}

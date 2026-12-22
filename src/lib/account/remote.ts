// A conta no Supabase vista pela sincronização. A interface deixa testar a sincronização sem rede.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Defaults, SyncKind } from './data'

export interface RemoteRow {
  kind: SyncKind
  data: unknown
  updated_at: string
}

export interface Remote {
  /** as linhas da conta (só dos tipos pedidos, se vierem) */
  fetchAll(kinds?: SyncKind[]): Promise<RemoteRow[]>
  /** grava se a edição for mais nova que a do servidor; false se o servidor tinha uma mais nova */
  put(kind: SyncKind, data: unknown, editedAt: string): Promise<boolean>
  isOwner(): Promise<boolean>
  putDefaults(defaults: Defaults): Promise<void>
  fetchDefaults(): Promise<Partial<Defaults>>
}

export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  return {
    async fetchAll(kinds) {
      const all = client.from('user_data').select('kind, data, updated_at').eq('user_id', userId)
      const { data, error } = await (kinds ? all.in('kind', kinds) : all)
      if (error) throw error
      return (data ?? []) as RemoteRow[]
    },
    async put(kind, data, editedAt) {
      const { data: ok, error } = await client.rpc('put_user_data', {
        p_kind: kind,
        p_data: data,
        p_edited_at: editedAt,
      })
      if (error) throw error
      return ok === true
    },
    async isOwner() {
      const { data, error } = await client.from('owners').select('user_id').eq('user_id', userId).maybeSingle()
      if (error) throw error
      return !!data
    },
    async putDefaults(d) {
      const updated_at = new Date().toISOString()
      const rows = (['addons', 'feeds', 'feed_default'] as const).map((kind) => ({
        kind,
        data: kind === 'feed_default' ? (d.feed_default ?? '') : d[kind],
        updated_at,
      }))
      const { error } = await client.from('defaults').upsert(rows)
      if (error) throw error
    },
    async fetchDefaults() {
      const { data, error } = await client.from('defaults').select('kind, data')
      if (error) throw error
      const out: Partial<Defaults> = {}
      for (const row of (data ?? []) as { kind: keyof Defaults; data: never }[]) out[row.kind] = row.data
      return out
    },
  }
}

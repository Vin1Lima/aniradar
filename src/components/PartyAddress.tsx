import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/account/client'
import { desktop } from '../lib/desktop'
import { usePrefs } from '../lib/prefs'

/** A sala deixa de valer em 10 minutos sem renovar (ver a migração salas_discord). */
const RENEW_MS = 4 * 60_000

/** Sem tela: enquanto a sala está aberta, deixa o endereço dela na conta, onde a atividade do Discord procura. */
export default function PartyAddress({ client = supabase }: { client?: SupabaseClient | null }) {
  const bridge = desktop()?.party
  const [{ discordApp }] = usePrefs()
  const [room, setRoom] = useState<string | null>(null)

  useEffect(() => {
    if (!bridge) return
    const take = (s: Awaited<ReturnType<typeof bridge.state>>) =>
      setRoom(s.status === 'on' ? (s.address?.replace(/\.trycloudflare\.com$/, '') ?? null) : null)
    let news = false
    let alive = true
    const off = bridge.onState((s) => {
      news = true
      take(s)
    })
    void bridge.state().then((s) => alive && !news && take(s))
    return () => {
      alive = false
      off()
    }
  }, [bridge])

  useEffect(() => {
    if (!bridge || !client || !room || !discordApp) return
    let alive = true
    const note = async (sala: string | null) => {
      const { error } = await client.rpc('anotar_sala', { p_app: discordApp, p_sala: sala })
      return !error
    }
    // um pedido por vez: fechar não pode chegar antes de abrir
    let last: Promise<unknown> = Promise.resolve()
    const renew = () => {
      last = last
        .then(() => note(room))
        .catch(() => false)
        .then((ok) => (alive ? bridge.fixed(ok) : undefined))
        .catch(() => {})
    }
    renew()
    const timer = setInterval(renew, RENEW_MS)
    return () => {
      alive = false
      clearInterval(timer)
      void last.then(() => note(null)).catch(() => {})
    }
  }, [bridge, client, room, discordApp])

  return null
}

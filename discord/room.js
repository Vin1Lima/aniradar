// Endereço fixo: a página mora no site do ViStream e pergunta ao Supabase qual é a sala de agora.

/** Por onde chegar à sala aberta deste aplicativo; null se não há nenhuma. */
export async function findRoom(rooms, app, get = fetch) {
  // a chave é pública. Vai também no endereço, caso o Discord não repasse o cabeçalho
  const query = new URLSearchParams({ p_app: app, apikey: rooms.key })
  const res = await get(`${rooms.find}?${query}`, { headers: { apikey: rooms.key }, cache: 'no-store' })
  if (!res.ok) throw new Error('não consegui perguntar a sala')
  const room = await res.json()
  return typeof room === 'string' && /^[a-z0-9-]{3,100}$/.test(room) ? rooms.path + room : null
}

export interface Rooms {
  /** onde perguntar */
  find: string
  key: string
  /** o que vem antes do nome da sala */
  path: string
}

export function findRoom(rooms: Rooms, app: string, get?: typeof fetch): Promise<string | null>

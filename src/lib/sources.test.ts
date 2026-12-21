import { expect, it } from 'vitest'
import { matchesTitle } from './sources'
import type { Version } from './versions'

const v = (title: string, details: string[] = []): Version => ({ key: title, source: 'Torrentio', title, details })

it('aceita pelo nome, pelo ano do filme ou pelo código do episódio', () => {
  const dune = { name: 'Dune', year: '2021' }
  expect(matchesTitle(v('Dune.2021.1080p.WEB-DL'), dune)).toBe(true)
  expect(matchesTitle(v('Duna (2021) 1080p Dublado'), dune)).toBe(true)
  expect(matchesTitle(v('[SOSSubs] Pocket Monsters (Pokemon) - Full Series', ['AG110 - Rune Gym.mkv']), dune)).toBe(false)

  const bb = { name: 'Breaking Bad', season: 2, episode: 1 }
  expect(matchesTitle(v('Breaking Bad S02 Complete 1080p'), bb)).toBe(true)
  expect(matchesTitle(v('Pack Temporada 2', ['Serie.S02E01.mkv']), bb)).toBe(true)
  expect(matchesTitle(v('Pack Temporada 2', ['Serie.2x01.mkv']), bb)).toBe(true)
  expect(matchesTitle(v('Outra Serie S02E10'), bb)).toBe(false)
  expect(matchesTitle(v('Spider-Man.No.Way.Home.2021.2160p'), { name: 'Spider-Man: No Way Home' })).toBe(true)
})

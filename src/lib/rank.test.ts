import { describe, expect, it } from 'vitest'
import { analyze, rankVersions, scoreVersion } from './rank'
import type { Version } from './versions'

const GB = 1024 ** 3
let n = 0
const v = (title: string, extra: Partial<Version> = {}): Version => ({
  key: `k${n++}`,
  source: 'Torrentio',
  title,
  details: [],
  magnet: 'magnet:?xt=urn:btih:' + 'a'.repeat(40),
  ...extra,
})

// títulos reais que o Torrentio devolveu para Frieren, episódio 2
const rapta = v('Frieren Beyond Journeys End S01 Season 1 1080p CR WEBRip Dual Audio 10bits x265-Rapta', {
  details: ["Frieren - S01E02.mkv", '👤 322 💾 285.13 MB ⚙️ NyaaSi', 'Dubbed / Dual Audio / 🇬🇧 / 🇵🇹 / 🇪🇸'],
  seeders: 322,
  size: 285 * 1024 ** 2,
  fileIdx: 1,
})
const remux = v('[PMR] Frieren Beyond Journey\'s End (BD Remux 1080p AVC FLAC AAC) [Dual Audio]', {
  details: ['Frieren - S01E02 (BD Remux).mkv', '👤 108 💾 6.98 GB'],
  seeders: 108,
  size: 6.98 * GB,
})
const subsplease = v('[SubsPlease] Sousou no Frieren - 02 (1080p) [E5A85899].mkv', {
  details: ['👤 96 💾 1.48 GB ⚙️ NyaaSi'],
  seeders: 96,
  size: 1.48 * GB,
})
const uhd = v('[Feibanyama] Frieren Season 1 [IQIYI WebRip 2160p HEVC OPUS Multi-Subs]', {
  details: ['👤 71 💾 1.5 GB', 'Multi Subs'],
  seeders: 71,
  size: 1.5 * GB,
})
const dead = v('[Grupo] Sousou no Frieren - 02 [1080p][POR-BR]', { seeders: 0 })

describe('analyze', () => {
  it('lê resolução, codec, legendas, áudio e pacote', () => {
    expect(analyze(rapta)).toMatchObject({ resolution: 1080, codec: 'hevc', ptbr: true, dualAudio: true, pack: true })
    expect(analyze(subsplease)).toMatchObject({ resolution: 1080, codec: null, ptbr: false, multiSubs: false, pack: false })
    expect(analyze(uhd)).toMatchObject({ resolution: 2160, codec: 'hevc', multiSubs: true })
    expect(analyze(remux)).toMatchObject({ codec: 'avc', remux: true })
    expect(analyze(v('[Erai-raws] Frieren - 01 ~ 28 [1080p][Multiple Subtitle] [ENG][POR-BR]'))).toMatchObject({
      ptbr: true,
      multiSubs: true,
      pack: true,
    })
  })
})

describe('rankVersions', () => {
  it('no app de desktop prefere seeds + legenda em português + 1080p', () => {
    const ranked = rankVersions([uhd, subsplease, remux, dead, rapta], { desktop: true })
    expect(ranked[0].version).toBe(rapta)
    expect(ranked[0].reasons).toEqual(expect.arrayContaining(['322 seeds', 'em português', '1080p', 'áudio duplo']))
    // sem seeds vai para o fim, mesmo com PT-BR
    expect(ranked.at(-1)!.version).toBe(dead)
    expect(ranked.at(-1)!.reasons).toContain('sem seeds')
  })

  it('arquivo grande demais perde para um normal com seeds parecidos', () => {
    const a = scoreVersion(remux, { desktop: true })
    const b = scoreVersion(subsplease, { desktop: true })
    expect(b.score).toBeGreaterThan(a.score)
    expect(a.reasons).toContain('arquivo grande (7 GB)')
  })

  it('no site, HEVC e AV1 perdem para AVC', () => {
    const avc = v('[Erai-raws] Sousou no Frieren - 02 [1080p CR WEB-DL AVC AAC][MultiSub]', { seeders: 50 })
    const hevc = v('[Erai-raws] Sousou no Frieren - 02 [1080p CR WEBRip HEVC AAC][MultiSub]', { seeders: 50 })
    const ranked = rankVersions([hevc, avc], { desktop: false })
    expect(ranked[0].version).toBe(avc)
    expect(ranked[1].reasons).toContain('HEVC (o navegador pode não tocar)')
    // no desktop o mpv toca os dois: empate, fica a ordem original
    expect(rankVersions([hevc, avc], { desktop: true })[0].version).toBe(hevc)
  })

  it('vídeo direto ganha de torrent', () => {
    const direct = v('Ep 2 1080p', { url: 'https://cdn.test/ep2.mkv', magnet: undefined })
    expect(rankVersions([rapta, direct], { desktop: true })[0].version).toBe(direct)
  })
  it('filme dublado ganha a razão certa e remux enorme fica para trás', () => {
    const dub = v('Duna 2021 1080p WEB-DL Dublado', { seeders: 80, size: 2.4 * GB })
    const big = v('Dune 2021 2160p UHD BluRay REMUX', { seeders: 300, size: 58 * GB })
    const [first, second] = rankVersions([big, dub], { desktop: true })
    expect(first.version).toBe(dub)
    expect(first.reasons).toContain('dublado em português')
    expect(second.reasons).toContain('arquivo enorme (58 GB)')
  })
  it('português só vira "legenda" quando o texto fala em legenda', () => {
    const erai = v('[Erai-raws] Sousou no Frieren - 02 [1080p][Multiple Subtitle][ENG][POR-BR]', { seeders: 10 })
    expect(scoreVersion(erai, { desktop: true }).reasons).toContain('legenda em português')
  })
})

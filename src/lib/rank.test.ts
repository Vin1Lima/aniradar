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

describe('etiquetas', () => {
  const reasons = (title: string) => scoreVersion(v(title, { url: 'https://site.test/1' }), { desktop: true }).reasons

  it('dublado sozinho não é áudio duplo', () => {
    expect(reasons('Anime Fire · Dublado - 1080p')).toEqual(['vídeo direto', 'dublado em português', '1080p'])
    expect(reasons('Frieren 1080p Dual Audio Dublado')).toContain('áudio duplo')
  })

  it('360p aparece como 360p', () => {
    expect(reasons('Anime Fire · Legendado - 360p')).toContain('360p')
    expect(reasons('Anime Fire · Legendado - 480p')).toContain('480p')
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

describe('preferir dublado em português', () => {
  const leg = (extra: Partial<Version> = {}) =>
    v('[Erai-raws] Frieren - 02 [1080p][Multiple Subtitle][POR-BR]', { seeders: 300, ...extra })
  const dub = (title: string, extra: Partial<Version> = {}) => v(title, { seeders: 20, ...extra })
  const first = (list: Version[], preferDub: boolean, desktop = true) =>
    rankVersions(list, { desktop, preferDub })[0].version

  it('dublado com seeds razoáveis passa na frente do legendado melhor', () => {
    const d = dub('Frieren S01E02 720p Dublado PT-BR')
    const l = leg()
    expect(first([l, d], true)).toBe(d)
    // desligada: como antes
    expect(first([l, d], false)).toBe(l)
    expect(rankVersions([l, d], { desktop: true })[0].version).toBe(l)
  })

  it('dublado sem seeds não passa na frente', () => {
    const d = dub('Frieren S01E02 720p Dublado PT-BR', { seeders: 0 })
    const l = leg({ seeders: 50 })
    expect(first([d, l], true)).toBe(l)
  })

  it('dublado enorme não passa na frente', () => {
    const d = dub('Frieren S01E02 1080p Dublado PT-BR', { seeders: 300, size: 20 * GB })
    const l = leg({ size: 1.4 * GB })
    expect(first([d, l], true)).toBe(l)
  })

  it('no site, dublado em HEVC não passa na frente do legendado em AVC', () => {
    const d = dub('Frieren S01E02 1080p x265 Dublado PT-BR', { seeders: 300 })
    const l = leg({ title: '[Erai-raws] Frieren - 02 [1080p x264][POR-BR]' })
    expect(first([d, l], true, false)).toBe(l)
  })

  it('"Dual Audio" de anime com bandeira de Portugal não é dublado em português', () => {
    expect(analyze(rapta).ptDub).toBe(false)
    const base = scoreVersion(rapta, { desktop: true }).score
    expect(scoreVersion(rapta, { desktop: true, preferDub: true }).score).toBe(base)
  })

  it('reconhece DUAL, Dual Áudio e Dub com português', () => {
    expect(analyze(v('Série S01E01 1080p WEB-DL DUAL 5.1 PT-BR')).ptDub).toBe(true)
    expect(analyze(v('Filme 2024 1080p Dual Áudio', { details: ['👤 40 💾 2 GB', '🇧🇷'] })).ptDub).toBe(true)
    expect(analyze(v('[Dub] Anime - 01 [1080p]', { details: ['Dub / 🇧🇷'] })).ptDub).toBe(true)
    expect(analyze(v('Filme 2024 1080p Dual Audio', { details: ['🇬🇧 / 🇵🇹'] })).ptDub).toBe(false)
  })

  it('anime "Dual Audio" (japonês e inglês) com legenda em português não é dublado', () => {
    expect(analyze(v('[DB] Frieren (Dual Audio 10bit BD1080p x265) [Multi-Subs: English, Portuguese, Spanish]')).ptDub).toBe(false)
    expect(analyze(v('Frieren S01 1080p BluRay Dual Audio x265 [Multi-Subs PT-BR]')).ptDub).toBe(false)
    expect(analyze(v('Frieren S01E02 1080p Dual Audio', { details: ['Legendas: PT-BR'] })).ptDub).toBe(false)
    // "Dual" como nome do filme
    expect(analyze(v('Dual 2022 1080p WEB-DL', { details: ['🇧🇷'] })).ptDub).toBe(false)
  })

  it('os colchetes dos grupos brasileiros dizem o áudio, mesmo com a legenda ao lado', () => {
    // títulos reais (Nyaa, pelo Torrentio)
    for (const title of [
      "[Anitsu] Sousou no Frieren (Frieren: Beyond Journey's End) S01 [BD 1080p x265 Opus] [DUAL JAP PT-BR] [SUB PT-BR ENG]",
      '[Anitsu] Jujutsu Kaisen (Sorcery Fight) S01 [BD 1080p x265 FLAC] [DUAL] [JPN PT-BR] [SUB PT-BR ENG]',
      '[WF] Sousou no Frieren (S01) [BD 1080p x265 OPUS][DUAL][PT-BR JAP]',
      '[WF] Sousou no Frieren 2nd Season [BD 1080p x265 OPUS AAC][DUAL][PT-BR]',
      // o Torrentio às vezes corta o fim do nome: estes grupos só dublam em português
      '[WF] Sousou no Frieren 2nd Season [BD 1080p x265 OPUS AAC][DUAL]…',
    ]) {
      expect(analyze(v(title)).ptDub, title).toBe(true)
    }
  })

  it('português num colchete de legenda, ou numa lista de línguas, não é áudio', () => {
    for (const title of [
      '[IceBlue] Jujutsu Kaisen (Season 2) - 17v2 [BD 1080p x265 FLAC][PT-BR][ES-LA][EN-US]',
      '[Grupo] Anime S01 [1080p][DUAL][PT-BR][ES-LA][EN-US]',
      '[Grupo] Anime S01 [1080p][DUAL][SUB PT-BR]',
      '[Grupo] Anime S01 [1080p][DUAL JAP ENG][PT-BR]',
      '[Kyoshiro] Jujutsu Kaisen 01-11 [Sub PT-BR] [1080p]',
      '[Judas] Sousou no Frieren (Season 02) [1080p][HEVC x265 10bit][Dual-Audio][Multi-Subs] (Batch)',
      '[WF] Anime - 01 [1080p][PT-BR]',
    ]) {
      expect(analyze(v(title)).ptDub, title).toBe(false)
    }
  })

  it('a lista de dublagens em inglês ("… Portuguese Dubs") diz que há áudio em português', () => {
    // títulos reais (Nyaa); o Torrentio tira as vírgulas
    for (const title of [
      "[ToonsHub] Frieren: Beyond Journey's End - 03 (Multi-Audio 1080p x264 AAC) [Multi-Subs] (English Japanese Hindi Tamil Spanish French German Portuguese Dubs)",
      '[ToonsHub] Chainsaw Man (Multi Dub) - S01E03 (WEB 1080p x264 AAC) (English Spanish Portuguese German French Russian Dubs) [Multi-Sub]',
      '[ToonsHub] Metallic Rouge S01E12 1080p CR WEB-DL x264 (Multi-Audio, Multi-Subs) [English, Portuguese, Spanish Dubs]',
      '[ToonsHub] DORAEMON NOBITAS SPACE HEROES (2018) 1080p AMZN WEB-DL DDP5.1 H.264 (Multi-Audio, Multi-Subs) (Japanese, Spanish, Portuguese Audios)',
      '[DemiHuman] HAIKYU!! The Dumpster Battle (2024) [Multi-Audio, Multi-Sub] (Japanese, English, Portuguese, Castilian Dubs + Subs)',
      'Wind Breaker - S01E10 - MULTi 1080p WEB x264 -NanDesuKa (CR).mkv (Japanese, Spanish, Hindi, English, French, Portuguese, German Dubs)',
      '[MKV] Dogtanian and the Three Muskehounds - TV & Movie [Brazilian Portuguese Dub] [DVDRip]',
    ]) {
      expect(analyze(v(title)).ptDub, title).toBe(true)
    }
  })

  it('"Portuguese" de legenda, ou dublagem sem português, não conta', () => {
    for (const title of [
      '[AnimeNoSekai] (Brazilian Portuguese Subs) Full Metal Panic Blu-Ray 1280x960',
      '[D4C] Saint Seiya (1986) - Netflix (English, Spanish, and Brazilian Portuguese) - R3T Synced',
      '[Grupo] Anime S01 1080p [Dual-Audio] (Portuguese Subs, English Dubs)',
      '[Grupo] Anime S01 1080p (English Dub, Portuguese Subs)',
      '[Grupo] Anime S01 1080p (English, Spanish Dubs) (English, Portuguese)',
      '[ToonsHub] Solo Leveling S01 1080p CR WEB-DL AAC2.0 x264 (Multi-Audio Multi-Subs) [Batch]',
    ]) {
      expect(analyze(v(title)).ptDub, title).toBe(false)
    }
  })

  it('"DUAL" nos sites brasileiros (BluDV, Comando) é português e o original', () => {
    // reais, do Torrentio: o site vem depois da engrenagem ou no nome do arquivo
    for (const [title, ...details] of [
      ['Oppenheimer.2023.1080p.BluRay.EAC3.AAC.DUAL.5.1', '👤 34 💾 5.4 GB ⚙️ Comando', 'Dual Audio', '🇬🇧', '🇵🇹'],
      ['Homem-Aranha Através do Aranhaverso 2023 1080p WEB-DL DUAL AAC', '👤 19 💾 3.58 GB ⚙️ Comando', 'Dual Audio', '🇬🇧', '🇵🇹'],
      ['Solo Leveling S01 2024 WEB-DL 1080p x264 DUAL 2.0', '👤 4 💾 1.36 GB ⚙️ BluDV', 'Dubbed', 'Dual Audio', '🇵🇹'],
      ['A Origem 4k 2160p Dual Audio WWW.BLUDV.TV', '👤 2 💾 24.62 GB ⚙️ ThePirateBay'],
      ['Kimetsu no Yaiba 1ª Temporada 1080p', 'Kimetsu.S01E03.1080p.WEB-DL.DUAL.COMANDO.TO.mkv'],
    ]) {
      expect(analyze(v(title, { details })).ptDub, title).toBe(true)
    }
    for (const [title, ...details] of [
      ['[Erai-raws] One Piece - 001~100 [720p][Multiple Subtitle]', '👤 4 💾 254.87 MB ⚙️ Comando', 'Multi Subs', '🇬🇧', '🇵🇹'],
      ['Oppenheimer.2023.1080p.MA.WEB-DL.DUAL.DD 5.1.H.265-TheBiscuitMan', '👤 16 💾 11.9 GB ⚙️ 1337x', 'Dual Audio', '🇮🇳'],
      ['Oppenheimer.2023.1080P-Dual-Lat', '👤 9 💾 3.32 GB ⚙️ Cinecalidad', 'Dual Audio', '🇲🇽'],
      // "Comando" e "Dual" como nome do filme
      ['Comando para Matar 1985 1080p Dual Audio', '👤 9 💾 3 GB ⚙️ 1337x', '🇬🇧'],
      ['Dual 2022 1080p WEB-DL Legendado', '👤 9 💾 3 GB ⚙️ BluDV', '🇵🇹'],
    ]) {
      expect(analyze(v(title, { details })).ptDub, title).toBe(false)
    }
  })

  it('a língua escrita logo depois de "Audio" é a do áudio', () => {
    for (const title of [
      'Kimi no Na wa 720p with audio JAP PT-BR ENG with subs PT-BR ENG',
      '[SuJu] Inazuma Eleven / Super Onze - 001-078 (KIDS | audio JPN ESP-LTN PT-BR | sub JPN ENG PT-BR)',
      "[yolerejiju] Mary and The Witch's Flower 2017 1080p BD AAC 2.0 x264 [Audio: EN-ES-FR-PT] [Sub: Multi]",
      'STREET FIGHTER II VICTORY (DUAL AUDIO PTBR + JAP) (LEGENDADO PTBR)',
      'Fullmetal Alchemist Brotherhood: Trial Audio: Pt-BR Jp En',
      '[ItachiUchiha] Chainsaw Man – The Movie: Reze Arc (2025) [AV1 OPUS][Multi Audio][JPN][ENG][ITA][DE][ES-LA][ES-ES][FR][PT-BR][RU][Multi Subs]',
      'Solo_Leveling_S01_2024_1080p_Dual_Audio_PT-BR_Japan',
    ]) {
      expect(analyze(v(title)).ptDub, title).toBe(true)
    }
    for (const title of [
      '[adn] Blade [BD][720p][AUDIO JAP_-_SUBS PT-PT]',
      '[Victor1139] The Mysterious Cities of Gold (1982) [Dual Audio: FR-EN | Subtitles: EN-PT]',
      'Attack on Titan The Final Season - 01 [1080p x264 AAC] [Multi-Audio] [Multi-Subs] [JP, EN, ES, PT-BR] [DDL]',
      '[Sav1or] Hinamatsuri Complete (EN|AR|DE|ES|FR|IT|PT) [BD][1080p][AV1][OPUS][Dual Audio]',
      '[Grupo] Anime S01 [1080p][Dual Audio][PT-BR][ES-LA][EN-US][Multi Subs]',
      '[Grupo] Anime S01 1080p Audio por Fulano',
      '[Grupo] Anime S01 1080p Audio JAP PT-BR Subs',
    ]) {
      expect(analyze(v(title)).ptDub, title).toBe(false)
    }
  })

  it('"MULTi" do VARYG e do ToonsHub: provavelmente tem português, abaixo do dublado certo', () => {
    // reais, do Torrentio: 31 de 33 páginas desses grupos listavam "Portuguese (Brazilian)" nos áudios
    const details = ['👤 35 💾 1.09 GB ⚙️ nekoBT', 'Dubbed', 'Multi Audio', 'Multi Subs', '🇬🇧', '🇵🇹']
    const varyg = v('[VARYG] BLEACH Thousand Year Blood War S01E41 GOD OF THUNDER 1080p DSNP WEB-DL MULTi AAC2.0 H.264 (Bleach: Sennen Kessen-hen - Kashin-tan Multi-Subs)', { seeders: 35, details })
    const toons = v('[ToonsHub] BLEACH Thousand-Year Blood War S01E45 1080p DSNP WEB-DL MULTi AAC2.0 H.264 (BLEACH: Sennen Kessen-hen Multi-Audio Multi-Subs)', { seeders: 35 })
    for (const m of [varyg, toons, v('BLEACH S01E45 DEFEND YOU 1080p DSNP WEB-DL MULTi AAC2.0 H.264-VARYG (Multi-Audio Multi-Subs)')]) {
      expect(analyze(m), m.title).toMatchObject({ ptDub: false, maybePtDub: true })
    }
    // passa na frente do legendado com a preferência ligada; com ela desligada, não muda nada
    const l = leg()
    expect(first([l, varyg], true)).toBe(varyg)
    expect(first([l, varyg], false)).toBe(l)
    expect(scoreVersion(varyg, { desktop: true, preferDub: true }).reasons).toContain('provavelmente dublado em português')
    // o dublado certo ganha do provável
    const d = v('Bleach S01E41 1080p Dublado', { seeders: 35 })
    expect(first([varyg, d], true)).toBe(d)
  })

  it('"MULTi" de outros grupos, ou só de legendas, não é provável', () => {
    for (const title of [
      'Bleach S17E41 MULTi 1080p DSNP WEB-DL AAC2.0 H.264-Tsundere-Raws',
      'BLEACH S01E45 1080p DSNP WEB-DL DUAL AAC2.0 H.264-VARYG (Dual-Audio Multi-Subs)',
      'BLEACH S01E27 A 1080p AMZN WEB-DL DDP2.0 H 264-VARYG (Multi-Subs)',
      '[ToonsHub] BLEACH S01E41 1080p DSNP WEB-DL AAC2.0 H.264 (Multi-Subs)',
    ]) {
      expect(analyze(v(title)).maybePtDub, title).toBe(false)
    }
  })

  it('a razão diz que é dublado', () => {
    const r = scoreVersion(dub('Frieren S01E02 720p Dublado PT-BR'), { desktop: true, preferDub: true })
    expect(r.reasons).toContain('dublado em português')
  })
})

it('a versão suspeita fica no fim, mesmo com nota melhor, e diz por quê', () => {
  const odd = { ...rapta, doubt: 'parece ser um extra' }
  const ranked = rankVersions([odd, dead], { desktop: true })
  expect(ranked.map((r) => r.version)).toEqual([dead, odd])
  expect(ranked[1].reasons[0]).toBe('parece ser um extra')
})

describe('na TV Samsung', () => {
  const tv = { desktop: true, tv: true }
  const v = (title: string, seeders = 50): Version => ({ key: title, source: 'Fonte', title, details: [], seeders, magnet: `magnet:${title}` })
  const order = (...titles: string[]) => rankVersions(titles.map((t) => v(t)), tv).map((r) => r.version.title)

  it('som que a TV não toca vai para o fim da fila, com o motivo', () => {
    const list = [v('Filme 1080p DTS-HD MA Dublado', 900), v('Filme 720p AAC', 3)]
    const ranked = rankVersions(list, tv)
    expect(ranked.map((r) => r.version.title)).toEqual(['Filme 720p AAC', 'Filme 1080p DTS-HD MA Dublado'])
    expect(ranked[1].reasons.join(' ')).toContain('som em DTS')
    // no PC nada muda
    expect(rankVersions(list, { desktop: true })[0].version.title).toBe('Filme 1080p DTS-HD MA Dublado')
  })

  it('TrueHD, FLAC, H.264 de 10 bits e DivX também', () => {
    for (const bad of ['Filme 1080p TrueHD Atmos', 'Anime 1080p FLAC', 'Anime 1080p Hi10P', 'Anime 1080p x264 10bit', 'Filme XviD']) {
      expect(order(bad, 'Filme 480p AAC')[0]).toBe('Filme 480p AAC')
    }
  })

  it('HEVC de 10 bits e Dolby Digital tocam', () => {
    for (const good of ['Filme 1080p HEVC 10bit', 'Filme 1080p DDP5.1 Atmos']) {
      expect(order('Filme 480p AAC', good)[0]).toBe(good)
    }
  })
})

it('sem qualidade no texto, usa a que o add-on informou', () => {
  const direct = (resolution?: number) => v('Oppenheimer', { details: ['🇧🇷 Dublado'], magnet: undefined, url: 'https://cdn.test/v', resolution })
  const [best, ...rest] = rankVersions([direct(2160), direct(), direct(1080)], { desktop: true })
  expect(best.version.resolution).toBe(1080)
  expect(best.reasons).toContain('1080p')
  expect(rest.map((r) => r.version.resolution)).toEqual([undefined, 2160])
  expect(analyze(v('Filme 720p', { resolution: 2160 })).resolution).toBe(720)
})

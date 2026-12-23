import { describe, expect, it } from 'vitest'
import { episodeFile, isOtherAnime, seasonFile } from './franchise'

// nomes reais do AniList e arquivos reais do Torrentio (kitsu:244:1)
const BLEACH = ['BLEACH', 'Bleach', 'ブリーチ']
const BLEACH_FAMILY = [
  'BLEACH: Sennen Kessen-hen', 'BLEACH: Thousand-Year Blood War', 'BLEACH TYBW',
  'Bleach the Movie: Hell Verse', 'Bleach Movie 4', 'BLEACH 20th PV', 'BURN THE WITCH',
]
const TYBW = ['BLEACH: Sennen Kessen-hen', 'BLEACH: Thousand-Year Blood War', 'BLEACH TYBW']

describe('isOtherAnime', () => {
  const other = (lines: string[], names = BLEACH, family = BLEACH_FAMILY) => isOtherAnime(lines, names, family)

  it('recusa o arquivo que diz ser a continuação', () => {
    expect(
      other(['Bleach 1080p', '[WF] BLEACH꞉ Sennen Kessen-hen - 01 [BD 1080p x265 OPUS][DUAL][2CD02524].mkv', '👤 9 💾 1.04 GB ⚙️ Comando', 'Dubbed / Dual Audio / 🇵🇹']),
    ).toBe(true)
    expect(other(['Bleach.Thousand.Year.Blood.War.S01E01.1080p.WEB'])).toBe(true)
    expect(other(['Bleach S17E01 Thousand-Year Blood War 1080p.mkv'])).toBe(true)
    expect(other(['[Erai-raws] Bleach TYBW - 01 [1080p].mkv'])).toBe(true)
  })
  it('num pacote com a franquia toda, vale o nome do arquivo', () => {
    const pack = '[台粤配] Bleach (Episode 1-406) (Sennen Kessen Hen) (Thousand Year Blood War)'
    expect(other([pack, 'Season 01/Bleach - 001.mkv', '👤 6 💾 214.66 MB'])).toBe(false)
    expect(other([pack, 'Season 17/Bleach Thousand-Year Blood War - 01.mkv'])).toBe(true)
  })
  it('fica com o que é do anime ou não diz de qual é', () => {
    expect(other(['[Erai-raws] Bleach - 001 ~ 366 [1080p][BATCH]', '[Erai-raws] Bleach - 001 [1080p].mkv'])).toBe(false)
    expect(other(['Bleach', '👤 10 💾 525.15 MB'])).toBe(false)
    expect(other(['[DBD-Raws][死神]', '[DBD-Raws][死神][001].mkv'])).toBe(false)
    expect(other(['Anime 01.mkv'])).toBe(false)
  })
  it('assistindo a continuação, os arquivos dela valem', () => {
    const family = [...BLEACH, 'BLEACH: Thousand Year Blood War Part 2', 'BLEACH: Sennen Kessen-hen - Ketsubetsu-tan', 'BLEACH TYBW']
    expect(other(['[WF] BLEACH꞉ Sennen Kessen-hen - 01.mkv'], TYBW, family)).toBe(false)
    expect(other(['Bleach S17E01.mkv'], TYBW, family)).toBe(false)
    expect(other(['Bleach TYBW - 05 - Something Part 2.mkv'], TYBW, family)).toBe(false)
    expect(other(['BLEACH Sennen Kessen-hen - Ketsubetsu-tan - 01.mkv'], TYBW, family)).toBe(true)
  })
  it('outras franquias: Dragon Ball Z, Naruto Shippuden, Hunter x Hunter 2011', () => {
    expect(other(['Dragon Ball Z - 001.mkv'], ['Dragon Ball'], ['Dragon Ball Z'])).toBe(true)
    expect(other(['Dragon Ball - 001.mkv'], ['Dragon Ball'], ['Dragon Ball Z'])).toBe(false)
    expect(other(['Naruto Shippuden - 001.mkv'], ['NARUTO'], ['Naruto: Shippuden'])).toBe(true)
    expect(other(['Hunter x Hunter (2011) - 01.mkv'], ['Hunter x Hunter'], ['Hunter x Hunter (2011)'])).toBe(true)
  })
  it('título de pacote que lista a franquia ("Dragon Ball / Z / GT") não prova nada', () => {
    const title = '[R2J Dragon Box Collection] Dragon Ball / Z / GT / Super / Movies [Dual Audio]'
    expect(other([title, '[R2J x264] DB - 001.mkv', '👤 3'], ['Dragon Ball'], ['Dragon Ball Z'])).toBe(false)
    expect(other(['Dragon Ball Z Complete', '001.mkv', '👤 3'], ['Dragon Ball'], ['Dragon Ball Z'])).toBe(true)
  })
  it('S01 de um ano bem depois é outra série (One Piece da Netflix)', () => {
    const live = ['ONE PIECE 2023 S01E01 Romance Dawn 1080p NF WEB-DL', '👤 69']
    expect(isOtherAnime(live, ['ONE PIECE'], [], 1999)).toBe(true)
    expect(isOtherAnime(live, ['ONE PIECE'], [])).toBe(false)
    expect(isOtherAnime(['One Piece (1999) - S01E01.mkv'], ['ONE PIECE'], [], 1999)).toBe(false)
    // o ano da série original num arquivo da continuação
    expect(isOtherAnime(['Bleach.2004.S17E01.1080p.mkv'], TYBW, BLEACH, 2022)).toBe(false)
    expect(isOtherAnime(['Shingeki no Kyojin 2014 S01E01.mkv'], ['Shingeki no Kyojin'], [], 2013)).toBe(false)
  })
  it('o que o parente tem a mais pode ser outro nome do próprio anime (Fullmetal Alchemist 2003)', () => {
    const names = ['Hagane no Renkinjutsushi', 'Fullmetal Alchemist', 'Full Metal Alchemist']
    const family = ['Hagane no Renkinjutsushi: FULLMETAL ALCHEMIST', 'Fullmetal Alchemist: Brotherhood']
    expect(isOtherAnime(['Season 1/[Anime Time] Fullmetal Alchemist - 001 - To Challenge The Sun.mkv'], names, family, 2003)).toBe(false)
    expect(isOtherAnime(['[Erai-raws] Fullmetal Alchemist - Brotherhood - 01 [1080p].mkv'], names, family, 2003)).toBe(true)
    expect(isOtherAnime(['Hagane no Renkinjutsushi Fullmetal Alchemist - 01.mkv'], names, family, 2003)).toBe(true)
  })
  it('nome parente que é só um número (ou "TV") não conta: seria o episódio', () => {
    expect(other(['Naruto 2.mkv'], ['Naruto'], ['Naruto 2'])).toBe(false)
    expect(other(['[RTKM] Bleach TV [001].mkv'], ['Bleach'], ['Bleach TV'])).toBe(false)
  })
})

describe('episodeFile', () => {
  const files = (...names: string[]) => names.map((name, index) => ({ index, name, length: 100 + index, isVideo: true }))
  const pick = (list: ReturnType<typeof files>, n: number) => episodeFile(list, n, BLEACH, BLEACH_FAMILY)?.name

  it.each([
    ['[Erai-raws] Bleach - 001 [1080p DSNP WEB-DL AVC AAC][EF0AF7BA].mkv', '[Erai-raws] Bleach - 010 [1080p].mkv'],
    ['Season 01/Bleach - S01E01 - The Day 2 - [x265 AAC].mkv', 'Season 01/Bleach - S01E11 - x.mkv'],
    ['[DBD-Raws][死神][001][1080P][HEVC-10bit].mkv', '[DBD-Raws][死神][101][1080P].mkv'],
    ['Bleach.E001.1080p.BluRay.HEVC.AAC2.0.x265.mkv', 'Bleach.E100.1080p.BluRay.mkv'],
    ['Bleach 01.mkv', 'Bleach 366.mkv'],
  ])('acha o episódio 1 em %s', (right, wrong) => {
    expect(pick(files(right, wrong), 1)).toBe(right)
    expect(pick(files(wrong, right), 1)).toBe(right)
  })
  it('não pega a continuação, outra temporada nem os extras do mesmo pacote', () => {
    const right = 'Season 1/Bleach - S01E01.mkv'
    expect(pick(files(right, 'Season 2/Bleach - S02E01.mkv', 'TYBW/Bleach TYBW - 01.mkv', 'Extras/Bleach NCOP - 01.mkv'), 1)).toBe(right)
  })
  it('sem o número no nome, não adivinha', () => {
    expect(pick(files('a.mkv', 'b.mkv'), 1)).toBeUndefined()
  })
})

it('seasonFile: num pacote de série, o arquivo da temporada e do episódio pedidos', () => {
  const files = ['Show.S01E01.mkv', 'Show.S01E02.mkv', 'Show.S02E02.mkv', 'Extras/Sample S01E02.mkv'].map((name, i) => ({ name, length: 100 - i }))
  expect(seasonFile(files, 1, 2)?.name).toBe('Show.S01E02.mkv')
  expect(seasonFile(files, 2, 2)?.name).toBe('Show.S02E02.mkv')
  expect(seasonFile(files, 3, 1)).toBeNull()
  for (const style of ['Show 1x0N.mkv', 'Show.T01E0N.mkv']) {
    const named = [1, 2].map((n) => ({ name: style.replace('N', String(n)), length: 10 - n }))
    expect(seasonFile(named, 1, 2)).toBe(named[1])
  }
  expect(seasonFile([{ name: '01.mkv', length: 9 }, { name: '02.mkv', length: 1 }], 1, 2)?.name).toBe('02.mkv')
})

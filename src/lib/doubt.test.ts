import { describe, expect, it } from 'vitest'
import { animeDoubt, titleDoubt } from './doubt'

// nomes reais de arquivos do Torrentio
describe('animeDoubt', () => {
  const OP = ['ONE PIECE']
  const FMAB = ['Hagane no Renkinjutsushi: FULLMETAL ALCHEMIST', 'Fullmetal Alchemist: Brotherhood']

  it('One Pace é uma reedição de fãs, com outra numeração', () => {
    expect(animeDoubt(['[One Pace][1-7] Romance Dawn [1080p]', '[One Pace][1] Romance Dawn 01 [1080p][E5F09F49].mkv'], OP)).toMatch(/fãs/)
    expect(animeDoubt(['[Erai-raws] One Piece - 001~100 [1080p]', '[Erai-raws] One Piece - 001 [1080p].mkv'], OP)).toBeUndefined()
  })
  it.each([
    ['[Erai-raws] One Piece - 0892 ~ 1089 [1080p][BATCH]', 'Specials/[Erai-raws] Barto no Himitsu no Heya! - 01 [1080p].mkv'],
    ['[A&C] Fullmetal Alchemist Brotherhood [BDRip 1080p]', '[A&C] Fullmetal Alchemist Brotherhood - OVA 1 [BDRip 1080p].mkv'],
    ['FMAB [TV+Special]', 'SPs/[VCB-Studio] Fullmetal Alchemist Brotherhood OVA 01 [BDRip 1080p].mkv'],
    ['Brotherhood [TV]', 'Fullmetal_Alchemist_2_Brotherhood_[OVA1]_[ru_&_jp].mkv'],
    ['Attack On Titan (Complete Collection) (S01-S04+OVA)', 'Attack On Titan OAD/[Anime Time] Attack on Titan OAD - 01.mkv'],
    ['Attack on Titan Complete Series + Specials', 'Special/Attack On Titan Special 01.mkv'],
    ['Attack on Titan (Season 1-4 + OVA)', 'OVA [台]/Lost Girls 01.mkv'],
    ['Naruto complete', 'Naruto - S00E01 - Special.mkv'],
    ['Shingeki no Kyojin OAD / Attack on Titan [OVA] [8 из 8]', 'E1 Ilse`s Notebook.mkv'],
  ])('extra no lugar do episódio: %s ¦ %s', (title, file) => {
    expect(animeDoubt([title, file, '👤 5'], FMAB)).toMatch(/extra/)
  })
  it.each([
    ['[Anime Time] One Piece (0001-1071+Movies+Specials) [BD+CR]', 'Season 01/[Anime Time] One Piece - 0001 - Im Luffy!.mkv'],
    ['One Piece [TV] [1-130]', '[pushPOP] One Piece - 001 [Special Edition HD] [1080p].mkv'],
    ['Fullmetal Alchemist Brotherhood (Series + OVAs + Specials) [BD]', 'Fullmetal Alchemist Brotherhood - 001 - The Full Metal Alchemist.mkv'],
    ['Fullmetal Alchemist (2003) - Series Movie Extras and Music', 'Episodes and Movie/Fullmetal Alchemist episode 01.mkv'],
    ['Attack on Titan', 'Shingeki no Kyojin/[Anipakku] Shingeki no Kyojin 01.mkv'],
    ['Pacote', 'Series + OVA/Naruto - 12 - A Special Training.mkv'],
  ])('episódio normal: %s ¦ %s', (title, file) => {
    expect(animeDoubt([title, file, '👤 5'], [...OP, ...FMAB])).toBeUndefined()
  })
  it('se o próprio anime é um OVA ou tem a palavra no nome, não conta', () => {
    expect(animeDoubt(['Shingeki no Kyojin OAD - 01.mkv'], ['Shingeki no Kyojin OAD'])).toBeUndefined()
    expect(animeDoubt(['Special A', 'Special A/Special A - 01.mkv'], ['Special A'])).toBeUndefined()
  })
})

describe('titleDoubt', () => {
  const doubt = (lines: string[], season: number, episode: number, name = 'Breaking Bad') => titleDoubt(lines, name, season, episode)

  it.each([
    ['Breaking Bad T4 720p Dual Latino-Ingles', '04 - CAPITULO 01.mkv', 1, 1],
    ['Во все тяжкие / Breaking Bad [S01-05] (2008-2013)', '2 Сезон/01. Семьсот тридцать семь.mkv', 1, 1],
    ['Breaking Bad Stagione 2 (2010).720p', 'Ep 01 - Seven Thirty-Seven.mkv', 1, 1],
    ['Друзья / Friends [S01-10] (1994-2004)', 'Friends Season 06 (BDRip 720p)/01. The One After Vegas.mkv', 1, 1],
    ['The.Office.Sezon01.MULTi', 'The.Office.S01E07.MULTi.1080p.mkv', 2, 1],
    ['Série', 'Serie 2x05.mkv', 2, 4],
    ['Série completa', '3ª Temporada/02 - Nome.mp4', 1, 2],
  ])('outro episódio: %s ¦ %s', (title, file, s, e) => {
    expect(doubt([title, file, '👤 5'], s, e)).toMatch(/outr/)
  })
  it.each([
    ['The Office (US) Full Series (2005) 720p', 'Season 2/The Office (US) - S00E01 - Webisodes.mkv', 2, 1],
    ['Breaking Bad S01-05e01-62', 'EXTRAS - Breaking Bad Orignal Minisodes by Fratposa/Breaking.bad.orignal.minsodes.01.mkv', 1, 1],
  ])('extra: %s ¦ %s', (title, file, s, e) => {
    expect(doubt([title, file], s, e)).toBeTruthy()
  })
  it.each([
    ['Breaking Bad 1 Temporada BDRip 720p dublado', '1 - Piloto.mp4', 1, 1],
    ['Breaking.Bad.1.2.3.4.5.Temporada.2008a2012.720p', 'Breaking.Bad.1.Temporada.2008.720p/1 - Piloto.mp4', 1, 1],
    ['Breaking Bad S01 1080p BluRay AV1', 'Breaking Bad S01 01.mkv', 1, 1],
    ['Breaking Bad 1ª 2ª 3ª 4ª 5ª Temporadas', 'Breaking Bad - 1ª Temporada/1 - Piloto.mp4', 1, 1],
    ['Breaking Bad', '01. Пилот.mkv', 1, 1],
    ['Breaking Bad Complete. All Seasons', 'Season 1/Breaking Bad Season 1 Episode 01 - Pilot.avi', 1, 1],
    ['LostFilm', 'Breaking_Bad_2013_S05е14_rus.mp4', 5, 14],
    ['Game Of Thrones', 'S03 - E09 - The Rains Of Castamere.mkv', 3, 9],
    ['UHD', 'Season_03/Game.of.Thrones.S03E.09.UHD.mkv', 3, 9],
    ['Stranger Things - Temporada 1 [HDTV][Cap.401][Castellano]', '👤 8', 4, 1],
    ['Série S01', 'Serie.S01E01E02.mkv', 1, 2],
    ['Série S01', 'Serie.S01E01-E03.mkv', 1, 2],
    ['The Office', 'T02E01 - Os Dundies.mkv', 2, 1],
    ['The Big Bang Theory Complete 1 2 3 4 5 6', 'Season 3/45 - The Creepy Candy.avi', 3, 5],
    ['Breaking Bad Season 1 2 3 & 4 + Extras', '👤 1', 1, 1],
  ])('é o episódio, ou não dá para saber: %s ¦ %s', (title, file, s, e) => {
    expect(doubt([title, file], s, e)).toBeUndefined()
  })
  it('nome com número ou com a palavra "special" não engana', () => {
    expect(doubt(['24 Season 2 720p', '01.mkv'], 2, 1, '24')).toBeUndefined()
    expect(doubt(['Law and Order', 'Law and Order Special Victims Unit/S02E01.mkv'], 2, 1, 'Law & Order: Special Victims Unit')).toBeUndefined()
  })
  it('especiais (temporada 0) não são conferidos', () => {
    expect(doubt(['Serie', 'Specials/S01E01.mkv'], 0, 1)).toBeUndefined()
  })
})

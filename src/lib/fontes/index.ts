// As fontes embutidas do ViStream: sites de anime que o próprio app lê (ver base.ts).
// Cada uma aparece na tela de add-ons com um botão de adicionar e vai com a conta para o PC e a TV.
import { ANIME_FIRE } from '../addons'
import type { Addon } from '../addons'
import { animeFireStreams } from '../animefire'
import { fonte as animeq } from './animeq'
import { fonte as animesfhd } from './animesfhd'
import { fonte as animesonlinecc } from './animesonlinecc'
import type { Fonte } from './base'
import { fonte as betteranime } from './betteranime'
import { fonte as dattebayobr } from './dattebayobr'
import { fonte as donghuanosekai } from './donghuanosekai'
import { fonte as meusanimes } from './meusanimes'

export const FONTES: Fonte[] = [
  {
    addon: ANIME_FIRE,
    about: 'Animes dublados e legendados, até 1080p.',
    streams: (path, deps) => animeFireStreams(path, deps),
  },
  { ...dattebayobr, tv: false },
  animesfhd,
  animesonlinecc,
  betteranime,
  animeq,
  meusanimes,
  { ...donghuanosekai, tv: false },
]

/** A fonte embutida que este add-on da lista representa; null se for um add-on comum (ou de uma versão mais nova do app). */
export const fonteOf = (addon: Addon): Fonte | null => FONTES.find((f) => f.addon.base === addon.base) ?? null

/** As fontes que valem neste aparelho (na TV, só as que o serviço dela consegue ler). */
export const fontesHere = (tv: boolean): Fonte[] => FONTES.filter((f) => !tv || f.tv !== false)

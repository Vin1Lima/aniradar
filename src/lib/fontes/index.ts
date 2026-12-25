// As fontes embutidas do ViStream: sites de anime que o próprio app lê (ver base.ts).
// Cada uma aparece na tela de add-ons com um botão de adicionar e vai com a conta para o PC e a TV.
import { ANIME_FIRE } from '../addons'
import type { Addon } from '../addons'
import { animeFireStreams } from '../animefire'
import type { Fonte } from './base'

export const FONTES: Fonte[] = [
  {
    addon: ANIME_FIRE,
    about: 'Animes dublados e legendados, até 1080p.',
    streams: (path) => animeFireStreams(path),
  },
]

/** A fonte embutida que este add-on da lista representa; null se for um add-on comum (ou de uma versão mais nova do app). */
export const fonteOf = (addon: Addon): Fonte | null => FONTES.find((f) => f.addon.base === addon.base) ?? null

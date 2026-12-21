import type { Media } from '../api/types'
import { displayTitle } from '../lib/text'
import ListControls from './ListControls'

/** Controles da lista na página de um anime. */
export default function StatusControls({ media }: { media: Media }) {
  return (
    <ListControls
      item={{
        id: media.id,
        title: displayTitle(media.title),
        cover: media.coverImage.large,
        totalEpisodes: media.episodes ?? null,
      }}
    />
  )
}

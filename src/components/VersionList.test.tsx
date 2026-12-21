import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { Version } from '../lib/versions'
import VersionList from './VersionList'

afterEach(() => localStorage.clear())

let n = 0
const v = (title: string, seeders: number): Version => ({
  key: `k${n++}`,
  source: 'Torrentio',
  title,
  details: [],
  magnet: 'magnet:?xt=urn:btih:' + 'a'.repeat(40),
  seeders,
})
const legendado = v('[Erai-raws] Frieren - 02 [1080p][POR-BR]', 300)
const dublado = v('Frieren S01E02 720p Dublado PT-BR', 20)

const show = (versions: Version[]) =>
  render(
    <VersionList
      label="Versões do episódio 2"
      loadKey="ep2"
      gather={async () => ({ versions, failed: [], noKitsu: false })}
      sources={['Torrentio']}
      canPlay
      desktop
      busy={false}
      onWatch={() => {}}
    />,
  )
const NO_DUB = 'Nenhuma versão dublada encontrada; tocando legendado.'
const dubOn = () => localStorage.setItem('aniradar:prefs:v1', JSON.stringify({ ptDub: true }))

it('com a opção ligada e uma versão dublada, ela vem primeiro e não há aviso', async () => {
  dubOn()
  show([legendado, dublado])
  const items = await screen.findAllByRole('listitem')
  expect(within(items[0]).getByText(/Dublado PT-BR/)).toBeInTheDocument()
  expect(screen.queryByText(NO_DUB)).toBeNull()
})

it('com a opção ligada e nenhuma dublada, avisa', async () => {
  dubOn()
  show([legendado])
  expect(await screen.findByText(NO_DUB)).toBeInTheDocument()
})

it('desligada, nem muda a ordem nem avisa', async () => {
  show([legendado, dublado])
  const items = await screen.findAllByRole('listitem')
  expect(within(items[0]).getByText(/Erai-raws/)).toBeInTheDocument()
  expect(screen.queryByText(NO_DUB)).toBeNull()
})

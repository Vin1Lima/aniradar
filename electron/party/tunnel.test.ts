// @vitest-environment node
import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { expect, it, vi } from 'vitest'
import { findCloudflared, openTunnel } from './tunnel'

function fake() {
  const proc = Object.assign(new EventEmitter(), { stderr: new EventEmitter(), kill: vi.fn(), exitCode: null })
  const spawn = vi.fn(() => proc as unknown as ChildProcess)
  return { proc, spawn, log: (s: string) => proc.stderr.emit('data', Buffer.from(s)) }
}

it('acha o cloudflared no PATH e na pasta do instalador', () => {
  const at = (file: string) => (f: string) => f === file
  expect(findCloudflared({ PATH: 'C:\\a;C:\\b' }, at('C:\\b\\cloudflared.exe'))).toBe('C:\\b\\cloudflared.exe')
  const installed = 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe'
  expect(findCloudflared({ 'ProgramFiles(x86)': 'C:\\Program Files (x86)' }, at(installed))).toBe(installed)
  expect(findCloudflared({}, () => false)).toBeNull()
})

it('usa primeiro o cloudflared que veio com o ViStream', () => {
  const bundled = 'C:\\ViStream\\resources\\programas\\cloudflared.exe'
  expect(findCloudflared({ PATH: 'C:\\a' }, () => true, bundled)).toBe(bundled)
  expect(findCloudflared({ PATH: 'C:\\a' }, (f) => f !== bundled, bundled)).toBe('C:\\a\\cloudflared.exe')
})

it('só entrega o endereço depois de o túnel ligar', async () => {
  const f = fake()
  const got = vi.fn()
  const t = openTunnel({ file: 'c.exe', port: 5000, configFile: 'vazio.yml', spawn: f.spawn, onExit: vi.fn() })
  void t.address.then(got)
  // o endereço chega partido em dois pedaços do log
  f.log('INF |  https://uma-palavra-e-')
  f.log('outra.trycloudflare.com  |\n')
  await Promise.resolve()
  expect(got).not.toHaveBeenCalled()
  f.log('INF Registered tunnel connection connIndex=0\n')
  expect(await t.address).toBe('uma-palavra-e-outra.trycloudflare.com')
  expect(f.spawn).toHaveBeenCalledWith('c.exe', [
    'tunnel', '--config', 'vazio.yml', '--no-autoupdate', '--url', 'http://127.0.0.1:5000',
  ])
})

it('não confunde o endereço da própria Cloudflare com o do túnel, e avisa quando não abre', async () => {
  const f = fake()
  const onExit = vi.fn()
  const t = openTunnel({ file: 'c.exe', port: 1, configFile: 'v', spawn: f.spawn, onExit })
  f.log('ERR failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": timeout\n')
  f.proc.emit('exit', 1)
  await expect(t.address).rejects.toThrow('túnel')
  expect(onExit).not.toHaveBeenCalled()
})

it('caiu depois de ligado: avisa; encerrado por nós: não', async () => {
  const f = fake()
  const onExit = vi.fn()
  const t = openTunnel({ file: 'c.exe', port: 1, configFile: 'v', spawn: f.spawn, onExit })
  f.log('https://a-b.trycloudflare.com\nRegistered tunnel connection\n')
  await t.address
  f.proc.emit('exit', 1)
  expect(onExit).toHaveBeenCalledTimes(1)

  const g = fake()
  const quiet = vi.fn()
  const u = openTunnel({ file: 'c.exe', port: 1, configFile: 'v', spawn: g.spawn, onExit: quiet })
  g.log('https://a-b.trycloudflare.com\nRegistered tunnel connection\n')
  await u.address
  u.close()
  expect(g.proc.kill).toHaveBeenCalled()
  g.proc.emit('exit', 0)
  expect(quiet).not.toHaveBeenCalled()
})

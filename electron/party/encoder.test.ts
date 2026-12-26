// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { converterArgs, ENCODERS, workingEncoders } from './encoder'

const nvenc = ENCODERS[0]
const cpu = ENCODERS[ENCODERS.length - 1]
const source = { url: 'http://127.0.0.1:5000/stream/abc/1', aid: 2, sid: 'no' as const }

describe('converterArgs', () => {
  it('converte para AV1 + Opus, o que o Discord do PC toca, a partir do ponto pedido', () => {
    const args = converterArgs({ ...source, start: 754.25 }, nvenc, 'canal')
    expect(args).toEqual(expect.arrayContaining(['--ovc=av1_nvenc', '--oac=libopus', '--of=hls', '--start=754.25', '--aid=2', '--sid=no']))
    expect(args.slice(-2)).toEqual(['--', source.url])
  })

  it('não lê a configuração da pessoa, não escreve no terminal e não chama o yt-dlp', () => {
    expect(converterArgs({ ...source, start: 0 }, nvenc, 'canal')).toEqual(
      expect.arrayContaining(['--no-config', '--terminal=no', '--ytdl=no', '--input-ipc-server=canal']),
    )
  })

  it('leva a legenda como está no player: arquivo, atraso e aparência', () => {
    const args = converterArgs(
      { ...source, start: 0, sid: 3, subFiles: ['http://x/leg.srt'], subDelay: 0.5, sub: { size: 'large' } },
      nvenc,
      'canal',
    )
    expect(args).toEqual(expect.arrayContaining(['--sid=3', '--sub-file=http://x/leg.srt', '--sub-delay=0.5', '--sub-scale=1.3']))
  })

  it('leva a identificação que alguns sites pedem', () => {
    const args = converterArgs({ ...source, start: 0, userAgent: 'UA', referer: 'https://a/' }, nvenc, 'canal')
    expect(args).toEqual(expect.arrayContaining(['--user-agent=UA', '--referrer=https://a/']))
  })

  it('nunca aumenta a imagem: até 1080p na placa, até 720p no processador', () => {
    const vf = (e: typeof nvenc) => converterArgs({ ...source, start: 0 }, e, 'c').find((a) => a.startsWith('--vf='))
    expect(vf(nvenc)).toContain('min(1920,iw)')
    expect(vf(cpu)).toContain('min(1280,iw)')
  })
})

describe('workingEncoders', () => {
  it('fica com as que funcionam neste PC, na ordem; o processador vale sempre', async () => {
    const probe = vi.fn(async (name: string) => name === 'av1_amf')
    expect((await workingEncoders(probe)).map((e) => e.name)).toEqual(['av1_amf', 'libsvtav1'])
    expect(probe).not.toHaveBeenCalledWith('libsvtav1')
  })
})

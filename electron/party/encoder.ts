// Como o vídeo é convertido para a Atividade do Discord. O Discord do PC não decodifica H.264
// (kUnsupportedConfig), que é o formato mais comum: o vídeo vai em AV1 com Opus.
import { mpvSubProps } from '../../src/lib/subStyle.ts'
import type { SubStyle } from '../../src/lib/subStyle.ts'

export interface Source {
  url: string
  aid: number | 'no'
  sid: number | 'no'
  subFiles?: string[]
  subDelay?: number
  sub?: SubStyle
  userAgent?: string
  referer?: string
}

export interface Encoder {
  /** nome no mpv (--ovc) */
  name: string
  /** largura máxima: o processador não dá conta de tanto quanto a placa */
  width: number
  opts: string
}

const GPU_RATE = 'b=4M,maxrate=5M,bufsize=8M,g=48'
/** Da melhor para a última saída. A última (processador) existe em qualquer PC. */
export const ENCODERS: Encoder[] = [
  { name: 'av1_nvenc', width: 1920, opts: `${GPU_RATE},rc=vbr,no-scenecut=1` },
  { name: 'av1_qsv', width: 1920, opts: GPU_RATE },
  { name: 'av1_amf', width: 1920, opts: GPU_RATE },
  { name: 'libsvtav1', width: 1280, opts: 'preset=12,crf=35,g=48' },
]

/** As que funcionam neste PC, na ordem. [probe] converte meio segundo de teste. */
export async function workingEncoders(probe: (name: string) => Promise<boolean>): Promise<Encoder[]> {
  const cards = ENCODERS.slice(0, -1)
  const ok = await Promise.all(cards.map((e) => probe(e.name).catch(() => false)))
  return [...cards.filter((_, i) => ok[i]), ENCODERS[ENCODERS.length - 1]]
}

export const probeArgs = (name: string, out: string): string[] => [
  '--no-config',
  '--terminal=no',
  `--o=${out}`,
  '--of=mp4',
  `--ovc=${name}`,
  '--vf=format=yuv420p',
  'av://lavfi:testsrc2=size=1280x720:rate=24:duration=0.5',
]

export const PLAYLIST = 'lista.m3u8'

/** Um mpv sem janela, que lê o vídeo e grava pedaços de ~2 s na pasta onde foi aberto. */
export function converterArgs(s: Source & { start: number }, enc: Encoder, pipe: string): string[] {
  return [
    '--no-config',
    '--terminal=no',
    `--input-ipc-server=${pipe}`,
    '--ytdl=no',
    '--cache=yes',
    // lê o mesmo vídeo que o player: guardar pouco para não disputar memória nem internet com ele
    '--demuxer-max-bytes=64MiB',
    '--demuxer-max-back-bytes=8MiB',
    '--force-seekable=yes',
    '--network-timeout=120',
    '--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=10',
    '--hwdec=no',
    '--hr-seek=yes',
    `--start=${s.start}`,
    `--aid=${s.aid}`,
    '--sub-auto=no',
    `--sid=${s.sid}`,
    ...(s.subFiles ?? []).map((f) => `--sub-file=${f}`),
    ...(s.subDelay ? [`--sub-delay=${s.subDelay}`] : []),
    ...(s.sub && Object.keys(s.sub).length ? mpvSubProps(s.sub).map(([k, v]) => `--${k}=${v}`) : []),
    ...(s.userAgent ? [`--user-agent=${s.userAgent}`] : []),
    ...(s.referer ? [`--referrer=${s.referer}`] : []),
    // nunca aumenta a imagem; lados pares, como o AV1 pede
    `--vf=lavfi=[scale='trunc(min(${enc.width},iw)/2)*2':-2,format=yuv420p]`,
    `--o=${PLAYLIST}`,
    '--of=hls',
    // temp_file: o pedaço só aparece com o nome final depois de completo
    '--ofopts=hls_time=2,hls_list_size=0,hls_playlist_type=event,hls_segment_type=fmp4,hls_flags=temp_file',
    `--ovc=${enc.name}`,
    `--ovcopts=${enc.opts}`,
    '--oac=libopus',
    '--oacopts=b=128k',
    '--audio-channels=stereo',
    '--audio-samplerate=48000',
    '--',
    s.url,
  ]
}

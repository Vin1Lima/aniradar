// Contas da página da Atividade: onde o filme deve estar e que pedaço falta.

/** Segundo do filme agora. [now]: a hora do PC de quem começou. */
export const target = (s, now) => (s.paused ? s.pos : s.pos + ((now - s.at) / 1000) * s.speed)

/** [diff]: segundos à frente da sala. Perto, acelera ou segura um pouco; longe, pula. */
export function correction(diff, speed) {
  if (Math.abs(diff) > 0.5) return { jump: true, rate: speed }
  if (Math.abs(diff) < 0.06) return { jump: false, rate: speed }
  return { jump: false, rate: speed * (diff > 0 ? 0.95 : 1.05) }
}

/** O primeiro pedaço que ainda não foi guardado, do ponto [pos] em diante. */
export const nextSegment = (segments, buffered, pos) =>
  segments.find((s) => s.to > pos && !buffered.some(([from, to]) => (s.from + s.to) / 2 >= from && (s.from + s.to) / 2 <= to)) ?? null

/** Quanto ampliar a imagem para reduzir as faixas; as proporções são largura ÷ altura. Mesma conta do player do PC. */
export function zoom(fit, screen, film) {
  const full = Math.max(screen / film, film / screen)
  if (fit === 'whole' || full < 1.02) return 1
  const most = Math.min(full, 1.35)
  return fit === 'fill' ? most : 1 + (most - 1) / 2
}

/** O que há no vídeo, pelo começo dele: se a página espera um som que não vem, nada toca. */
export const codecs = (init) => `av01.0.08M.08${new TextDecoder('latin1').decode(init).includes('Opus') ? ',opus' : ''}`

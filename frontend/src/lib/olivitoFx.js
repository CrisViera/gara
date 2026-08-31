/** Efectos de Olivito: sonido sintético + háptica de dados */

let audioCtx = null

function getCtx() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!audioCtx) audioCtx = new AC()
  return audioCtx
}

export function resumeOlivitoAudio() {
  const ctx = getCtx()
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {})
}

/** Cascabel corto de dados (Web Audio, sin assets) */
export function playDiceSound() {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = getCtx()
    if (!ctx) return
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime
    for (let i = 0; i < 5; i++) {
      const t0 = now + i * 0.045
      const noiseLen = 0.06 + Math.random() * 0.04
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * noiseLen), ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let j = 0; j < data.length; j++) {
        data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (data.length * 0.28))
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = 900 + Math.random() * 1400
      filter.Q.value = 0.7
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.22 - i * 0.03, t0 + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + noiseLen)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(t0)
      src.stop(t0 + noiseLen + 0.02)
    }
    // “golpe” final
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(180, now + 0.22)
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.38)
    g.gain.setValueAtTime(0.0001, now + 0.22)
    g.gain.exponentialRampToValueAtTime(0.12, now + 0.24)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now + 0.22)
    osc.stop(now + 0.42)
  } catch {
    /* ignore */
  }
}

export function playRevealSound() {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(520, now)
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.12)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.09, now + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.24)
  } catch {
    /* ignore */
  }
}

export function hapticDice(phase = 'roll') {
  try {
    if (typeof navigator === 'undefined' || !navigator.vibrate) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (phase === 'roll') navigator.vibrate([18, 28, 14, 28, 18, 40, 32])
    else if (phase === 'land') navigator.vibrate([10, 20, 40])
    else if (phase === 'share') navigator.vibrate([12, 24, 12])
    else navigator.vibrate(14)
  } catch {
    /* ignore */
  }
}

<script setup>
import { computed } from 'vue'

const props = defineProps({
  turn: { type: String, default: 'idle' },
  transcript: { type: String, default: '' },
  error: { type: String, default: '' },
  name: { type: String, default: '' },
})

const emit = defineEmits(['stop', 'ready', 'barge'])

const copy = computed(() => {
  const n = String(props.name || '').trim()
  return {
    listening: n ? `Te escucho, ${n}` : 'Te escucho',
    thinking: n ? `${n}, un momento…` : 'Pensando…',
    speaking: 'Gara está hablando',
    idle: 'Modo voz',
  }
})

const phase = computed(() => {
  const t = props.turn
  if (t === 'thinking' || t === 'speaking' || t === 'listening') return t
  return 'listening'
})

const lively = computed(
  () => props.turn === 'speaking' || (props.turn === 'listening' && Boolean(props.transcript)),
)

function onStageActivate() {
  if (props.turn === 'speaking' || props.turn === 'thinking') emit('barge')
}
</script>

<template>
  <div
    class="voice-hud"
    :data-turn="phase"
    :data-lively="lively"
    role="dialog"
    aria-modal="true"
    aria-label="Modo escucha"
  >
    <div class="wash" aria-hidden="true">
      <span class="turn-wash" data-turn="listening" />
      <span class="turn-wash" data-turn="thinking" />
      <span class="turn-wash" data-turn="speaking" />
      <span class="blob b1" />
      <span class="blob b2" />
      <span class="blob b3" />
      <span class="veil" />
    </div>

    <div
      class="stage"
      role="button"
      tabindex="0"
      :aria-label="copy[turn] || copy.idle"
      @click="onStageActivate"
      @keydown.enter.prevent="onStageActivate"
    >
      <span class="ring r1" aria-hidden="true" />
      <span class="ring r2" aria-hidden="true" />
      <span class="ring r3" aria-hidden="true" />
      <span class="orbit" aria-hidden="true">
        <i /><i /><i />
      </span>
      <span class="core" aria-hidden="true">
        <span class="wave" data-kind="listen">
          <i /><i /><i /><i /><i />
        </span>
        <span class="think" data-kind="think" aria-hidden="true">
          <i /><i /><i />
        </span>
        <span class="speak" data-kind="speak" aria-hidden="true">
          <i /><i /><i /><i /><i /><i /><i />
        </span>
      </span>
    </div>

    <p class="status">{{ copy[turn] || copy.idle }}</p>
    <p v-if="transcript && transcript !== '…'" class="heard">{{ transcript }}</p>
    <p v-else class="hint">
      {{
        turn === 'speaking'
          ? 'Toca para callarla'
          : turn === 'thinking'
            ? 'Estoy dándole forma a la respuesta'
            : 'Habla con naturalidad'
      }}
    </p>

    <p v-if="error" class="hud-error">{{ error }}</p>
    <div class="hud-actions">
      <button type="button" class="stop" @click="emit('stop')">Parar</button>
      <button
        v-if="turn === 'listening'"
        type="button"
        class="ready"
        @click="emit('ready')"
      >
        Ya he terminado
      </button>
    </div>
  </div>
</template>

<style scoped>
.voice-hud {
  --hud-a: #0a7ea4;
  --hud-b: #1aade6;
  --hud-c: #7ee0ff;
  --hud-glow: rgba(78, 202, 245, 0.35);
  --hud-bg0: #061018;

  position: fixed;
  inset: 0;
  z-index: 35;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.85rem;
  padding: calc(1.2rem + var(--safe-top)) 1.25rem calc(1.6rem + var(--safe-bottom));
  color: #e8f4fb;
  overflow: hidden;
  background: var(--hud-bg0);
  transition:
    color 0.7s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    background-color 0.9s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.voice-hud[data-turn='listening'] {
  --hud-a: #0a7ea4;
  --hud-b: #1aade6;
  --hud-c: #9ae8ff;
  --hud-glow: rgba(90, 210, 255, 0.42);
  --hud-bg0: #041018;
  color: #e8f4fb;
}

.voice-hud[data-turn='thinking'] {
  --hud-a: #2a6b72;
  --hud-b: #3d9aa0;
  --hud-c: #c9e8a8;
  --hud-glow: rgba(180, 200, 120, 0.28);
  --hud-bg0: #0a1210;
  color: #eef6ea;
}

.voice-hud[data-turn='speaking'] {
  --hud-a: #0d6b5c;
  --hud-b: #1fbfa0;
  --hud-c: #7dffd4;
  --hud-glow: rgba(80, 230, 190, 0.45);
  --hud-bg0: #041410;
  color: #e8fff8;
}

.wash {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.turn-wash {
  position: absolute;
  inset: 0;
  opacity: 0;
  transform: scale(1.04);
  transition:
    opacity 1s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 1.15s var(--ease-spring, cubic-bezier(0.28, 1.15, 0.42, 1));
  will-change: opacity, transform;
}
.turn-wash[data-turn='listening'] {
  background:
    radial-gradient(ellipse 80% 55% at 50% 36%, rgba(26, 173, 230, 0.32), transparent 62%),
    linear-gradient(180deg, #0b2432 0%, #041018 52%, #071820 100%);
}
.turn-wash[data-turn='thinking'] {
  background:
    radial-gradient(ellipse 80% 55% at 50% 36%, rgba(90, 158, 154, 0.28), transparent 62%),
    linear-gradient(180deg, #13241f 0%, #0a1210 52%, #0c1614 100%);
}
.turn-wash[data-turn='speaking'] {
  background:
    radial-gradient(ellipse 80% 55% at 50% 36%, rgba(31, 191, 160, 0.32), transparent 62%),
    linear-gradient(180deg, #0c2a24 0%, #041410 52%, #071a16 100%);
}

.voice-hud[data-turn='listening'] .turn-wash[data-turn='listening'],
.voice-hud[data-turn='thinking'] .turn-wash[data-turn='thinking'],
.voice-hud[data-turn='speaking'] .turn-wash[data-turn='speaking'] {
  opacity: 1;
  transform: scale(1);
}

.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(52px);
  opacity: 0.55;
  will-change: transform;
  transition:
    background 0.9s ease,
    opacity 0.9s ease;
}

.b1 {
  width: min(70vw, 28rem);
  height: min(70vw, 28rem);
  left: -12%;
  top: 8%;
  background: color-mix(in srgb, var(--hud-b) 55%, transparent);
  animation: drift-a 9s ease-in-out infinite alternate;
}

.b2 {
  width: min(85vw, 34rem);
  height: min(85vw, 34rem);
  right: -18%;
  bottom: 0%;
  background: color-mix(in srgb, var(--hud-a) 50%, transparent);
  animation: drift-b 11s ease-in-out infinite alternate;
}

.b3 {
  width: min(48vw, 18rem);
  height: min(48vw, 18rem);
  left: 38%;
  top: 58%;
  background: color-mix(in srgb, var(--hud-c) 35%, transparent);
  animation: drift-c 7.5s ease-in-out infinite alternate;
}

.veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 42%, transparent 18%, rgba(0, 0, 0, 0.28) 72%),
    radial-gradient(circle at 50% 100%, rgba(0, 0, 0, 0.35), transparent 42%);
  opacity: 0.85;
  transition: opacity 0.8s ease;
}

.stage,
.status,
.heard,
.hint,
.hud-error,
.hud-actions {
  position: relative;
  z-index: 1;
}

.stage {
  width: min(58vmin, 20rem);
  height: min(58vmin, 20rem);
  border: 0;
  background: none;
  cursor: pointer;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
}

.ring,
.core,
.orbit {
  position: absolute;
  border-radius: 50%;
}

.ring {
  inset: 6%;
  border: 1.5px solid color-mix(in srgb, var(--hud-c) 42%, transparent);
  animation: sonar 2.6s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) infinite;
  transition: border-color 0.5s ease;
}

.r2 {
  animation-delay: 0.85s;
}
.r3 {
  animation-delay: 1.7s;
}

.orbit {
  inset: 18%;
  border: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.4s ease;
}
.orbit i {
  position: absolute;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: var(--hud-c);
  box-shadow: 0 0 12px var(--hud-glow);
  top: 50%;
  left: 50%;
  margin: -0.28rem;
}

.core {
  inset: 28%;
  background:
    radial-gradient(circle at 50% 40%, var(--hud-c) 0%, var(--hud-b) 40%, var(--hud-a) 78%, color-mix(in srgb, var(--hud-a) 70%, #000) 100%);
  box-shadow:
    0 0 0 6px color-mix(in srgb, var(--hud-glow) 55%, transparent),
    0 14px 40px color-mix(in srgb, var(--hud-a) 55%, transparent),
    0 0 48px var(--hud-glow);
  display: grid;
  place-items: center;
  animation: glow-listen 2.4s ease-in-out infinite;
  transition:
    inset 0.45s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)),
    box-shadow 0.45s ease,
    filter 0.45s ease;
}

.wave,
.think,
.speak {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  opacity: 0;
  transform: scale(0.92);
  transition:
    opacity 0.35s ease,
    transform 0.45s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1));
  pointer-events: none;
}

.wave {
  height: auto;
  width: 46%;
  margin: auto;
  inset: auto;
  gap: 0.28rem;
}
.think {
  gap: 0.42rem;
}
.speak {
  width: 58%;
  height: auto;
  margin: auto;
  inset: auto;
  gap: 0.2rem;
}

.wave i,
.speak i {
  display: block;
  width: 0.28rem;
  height: 28%;
  border-radius: 999px;
  background: #f4fcff;
  opacity: 0.92;
  transform-origin: center;
}

.think i {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
  background: #f6fff0;
  opacity: 0.85;
  box-shadow: 0 0 10px color-mix(in srgb, var(--hud-c) 60%, transparent);
}

/* ——— Escuchando: sonar abierto + barras de mic ——— */
.voice-hud[data-turn='listening'] .wave {
  opacity: 1;
  transform: none;
}
.voice-hud[data-turn='listening'] .wave i {
  animation: bar-listen 1.15s ease-in-out infinite;
}
.voice-hud[data-turn='listening'] .wave i:nth-child(1) { animation-delay: 0s; }
.voice-hud[data-turn='listening'] .wave i:nth-child(2) { animation-delay: 0.12s; height: 46%; }
.voice-hud[data-turn='listening'] .wave i:nth-child(3) { animation-delay: 0.24s; height: 72%; }
.voice-hud[data-turn='listening'] .wave i:nth-child(4) { animation-delay: 0.12s; height: 46%; }
.voice-hud[data-turn='listening'] .wave i:nth-child(5) { animation-delay: 0s; }

.voice-hud[data-turn='listening'] .ring {
  animation-name: sonar;
  animation-duration: 2.15s;
}
.voice-hud[data-turn='listening'][data-lively='true'] .ring {
  animation-duration: 1.25s;
  border-color: color-mix(in srgb, var(--hud-c) 70%, transparent);
}
.voice-hud[data-turn='listening'][data-lively='true'] .core {
  animation-duration: 0.85s;
  box-shadow:
    0 0 0 9px color-mix(in srgb, var(--hud-glow) 70%, transparent),
    0 14px 44px color-mix(in srgb, var(--hud-a) 60%, transparent),
    0 0 64px var(--hud-glow);
}
.voice-hud[data-turn='listening'][data-lively='true'] .wave i {
  animation-duration: 0.5s;
}
.voice-hud[data-turn='listening'] .b1,
.voice-hud[data-turn='listening'] .b2,
.voice-hud[data-turn='listening'] .b3 {
  animation-duration: 8s, 10s, 7s;
}

/* ——— Pensando: órbita lenta + puntos ——— */
.voice-hud[data-turn='thinking'] .think {
  opacity: 1;
  transform: none;
}
.voice-hud[data-turn='thinking'] .think i {
  animation: think-dot 1.4s ease-in-out infinite;
}
.voice-hud[data-turn='thinking'] .think i:nth-child(1) { animation-delay: 0s; }
.voice-hud[data-turn='thinking'] .think i:nth-child(2) { animation-delay: 0.22s; }
.voice-hud[data-turn='thinking'] .think i:nth-child(3) { animation-delay: 0.44s; }

.voice-hud[data-turn='thinking'] .orbit {
  opacity: 1;
  animation: spin 4.8s linear infinite;
}
.voice-hud[data-turn='thinking'] .orbit i:nth-child(1) {
  transform: rotate(0deg) translateX(min(18vmin, 6.2rem));
}
.voice-hud[data-turn='thinking'] .orbit i:nth-child(2) {
  transform: rotate(120deg) translateX(min(18vmin, 6.2rem));
}
.voice-hud[data-turn='thinking'] .orbit i:nth-child(3) {
  transform: rotate(240deg) translateX(min(18vmin, 6.2rem));
}

.voice-hud[data-turn='thinking'] .ring {
  animation-name: sonar-soft;
  animation-duration: 4.2s;
  opacity: 0.45;
}
.voice-hud[data-turn='thinking'] .core {
  inset: 30%;
  animation-name: glow-think;
  animation-duration: 3.2s;
  filter: saturate(0.9) brightness(0.95);
}
.voice-hud[data-turn='thinking'] .b1 {
  animation-duration: 14s;
  opacity: 0.4;
}
.voice-hud[data-turn='thinking'] .b2 {
  animation-duration: 16s;
  opacity: 0.38;
}
.voice-hud[data-turn='thinking'] .b3 {
  animation-duration: 12s;
  opacity: 0.32;
}

/* ——— Respondiendo: expansión viva + ecualizador ——— */
.voice-hud[data-turn='speaking'] .speak {
  opacity: 1;
  transform: none;
}
.voice-hud[data-turn='speaking'] .speak i {
  animation: bar-speak 0.7s ease-in-out infinite;
  height: 34%;
}
.voice-hud[data-turn='speaking'] .speak i:nth-child(1) { animation-delay: 0s; height: 28%; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(2) { animation-delay: 0.07s; height: 52%; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(3) { animation-delay: 0.14s; height: 78%; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(4) { animation-delay: 0.05s; height: 94%; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(5) { animation-delay: 0.16s; height: 70%; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(6) { animation-delay: 0.09s; height: 48%; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(7) { animation-delay: 0.02s; height: 30%; }

.voice-hud[data-turn='speaking'] .ring {
  animation-name: sonar-speak;
  animation-duration: 1.15s;
  border-color: color-mix(in srgb, var(--hud-c) 65%, transparent);
}
.voice-hud[data-turn='speaking'] .core {
  inset: 26%;
  animation-name: glow-speak;
  animation-duration: 0.95s;
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--hud-glow) 65%, transparent),
    0 16px 48px color-mix(in srgb, var(--hud-a) 55%, transparent),
    0 0 72px var(--hud-glow);
}
.voice-hud[data-turn='speaking'] .b1,
.voice-hud[data-turn='speaking'] .b2,
.voice-hud[data-turn='speaking'] .b3 {
  animation-duration: 5.5s, 6.5s, 5s;
  opacity: 0.62;
}

.status {
  margin: 0.4rem 0 0;
  font-family: var(--font-display);
  font-size: clamp(1.6rem, 6vw, 2.4rem);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-align: center;
  transition: color 0.45s ease;
}

.heard,
.hint {
  margin: 0;
  max-width: 22rem;
  text-align: center;
  min-height: 1.4em;
}

.heard {
  font-size: 1.05rem;
  color: color-mix(in srgb, #fff 88%, var(--hud-c));
}

.hint {
  font-size: 0.92rem;
  color: color-mix(in srgb, #fff 55%, transparent);
}

.hud-error {
  margin: 0;
  color: #ffb4ad;
  font-size: 0.88rem;
  text-align: center;
  max-width: 22rem;
}

.hud-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
  width: min(100%, 22rem);
  margin-top: 0.6rem;
}

.stop {
  width: 100%;
  min-height: 3.4rem;
  border: 0;
  border-radius: 999px;
  background: #f3fbff;
  color: #102028;
  font-weight: 800;
  font-size: 1.05rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
  touch-action: manipulation;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
  transition: background 0.35s ease, color 0.35s ease;
}

.voice-hud[data-turn='thinking'] .stop {
  background: #f4faf0;
  color: #142018;
}
.voice-hud[data-turn='speaking'] .stop {
  background: #eefcf7;
  color: #0e221c;
}

.stop:active {
  transform: scale(0.98);
}

.ready {
  border: 0;
  background: none;
  color: color-mix(in srgb, var(--hud-c) 80%, #fff);
  font-weight: 700;
  font-size: 0.95rem;
  cursor: pointer;
  padding: 0.45rem 0.8rem;
  min-height: 2.6rem;
  touch-action: manipulation;
}

@keyframes drift-a {
  from { transform: translate3d(0, 0, 0) scale(1); }
  to { transform: translate3d(6%, 4%, 0) scale(1.08); }
}
@keyframes drift-b {
  from { transform: translate3d(0, 0, 0) scale(1.05); }
  to { transform: translate3d(-5%, -6%, 0) scale(1); }
}
@keyframes drift-c {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(4%, -8%, 0); }
}

@keyframes sonar {
  0% { transform: scale(0.72); opacity: 0.55; }
  70% { opacity: 0.12; }
  100% { transform: scale(1.18); opacity: 0; }
}
@keyframes sonar-soft {
  0% { transform: scale(0.78); opacity: 0.35; }
  100% { transform: scale(1.08); opacity: 0; }
}
@keyframes sonar-speak {
  0% { transform: scale(0.68); opacity: 0.7; }
  55% { opacity: 0.18; }
  100% { transform: scale(1.28); opacity: 0; }
}

@keyframes glow-listen {
  0%, 100% { transform: scale(1); filter: brightness(1); }
  50% { transform: scale(1.04); filter: brightness(1.1); }
}
@keyframes glow-think {
  0%, 100% { transform: scale(1) rotate(0deg); filter: brightness(0.95) saturate(0.9); }
  50% { transform: scale(1.03) rotate(2deg); filter: brightness(1.05) saturate(1); }
}
@keyframes glow-speak {
  0%, 100% { transform: scale(1); filter: brightness(1.05); }
  50% { transform: scale(1.07); filter: brightness(1.18); }
}

@keyframes bar-listen {
  0%, 100% { transform: scaleY(0.45); }
  50% { transform: scaleY(1); }
}
@keyframes bar-speak {
  0%, 100% { transform: scaleY(0.35); }
  40% { transform: scaleY(1.05); }
  70% { transform: scaleY(0.55); }
}
@keyframes think-dot {
  0%, 100% { transform: translateY(0); opacity: 0.45; }
  50% { transform: translateY(-0.35rem); opacity: 1; }
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-height: 560px) {
  .stage {
    width: min(38vmin, 12.5rem);
    height: min(38vmin, 12.5rem);
  }
  .status {
    font-size: 1.25rem;
    margin-top: 0;
  }
  .hud-actions {
    margin-top: 0.2rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ring,
  .core,
  .orbit,
  .blob,
  .wave i,
  .think i,
  .speak i {
    animation: none !important;
  }
  .ring {
    opacity: 0.25;
  }
  .orbit {
    opacity: 0;
  }
  .wave,
  .think,
  .speak {
    transition: none;
  }
  .turn-wash {
    transition: opacity 0.2s ease;
    transform: none !important;
  }
}
</style>

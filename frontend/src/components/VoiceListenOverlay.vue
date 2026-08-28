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
    speaking: 'Gara responde',
    idle: 'Manos libres',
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

const hint = computed(() => {
  if (props.turn === 'speaking') return 'Toca el orbe para callarla'
  if (props.turn === 'thinking') return 'Estoy preparando la respuesta'
  return 'Habla con naturalidad'
})

const showHeard = computed(() => Boolean(props.transcript && props.transcript !== '…'))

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
    aria-label="Modo manos libres"
  >
    <button type="button" class="voice-backdrop" aria-label="Salir del modo voz" @click="emit('stop')">
      <span class="ambient" aria-hidden="true">
        <span class="blob b1" />
        <span class="blob b2" />
        <span class="blob b3" />
      </span>
    </button>

    <div class="voice-panel">
      <div class="panel-shimmer" aria-hidden="true" />
      <div class="panel-glow" aria-hidden="true" />

      <button
        type="button"
        class="orb-stage hud-item"
        style="--i: 0"
        :aria-label="copy[turn] || copy.idle"
        @click="onStageActivate"
      >
        <span class="ring r1" aria-hidden="true" />
        <span class="ring r2" aria-hidden="true" />
        <span class="ring r3" aria-hidden="true" />
        <span class="orbit" aria-hidden="true"><i /><i /><i /></span>
        <span class="orb-core" aria-hidden="true">
          <span class="glyph listen"><i /><i /><i /><i /><i /></span>
          <span class="glyph think"><i /><i /><i /></span>
          <span class="glyph speak"><i /><i /><i /><i /><i /><i /><i /></span>
        </span>
      </button>

      <div class="voice-copy hud-item" style="--i: 1">
        <Transition name="phase-line" mode="out-in">
          <p :key="phase" class="status">{{ copy[turn] || copy.idle }}</p>
        </Transition>
        <Transition name="heard-line" mode="out-in">
          <p v-if="showHeard" :key="transcript" class="heard">{{ transcript }}</p>
          <p v-else key="hint" class="hint">{{ hint }}</p>
        </Transition>
        <Transition name="heard-line">
          <p v-if="error" key="err" class="hud-error">{{ error }}</p>
        </Transition>
      </div>

      <div class="voice-actions hud-item" style="--i: 2">
        <Transition name="btn-pop">
          <button v-if="turn === 'listening'" key="ready" type="button" class="btn ready" @click="emit('ready')">
            Ya he terminado
          </button>
        </Transition>
        <button type="button" class="btn stop" @click="emit('stop')">Parar</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.voice-hud {
  --orb: var(--sea-deep, #1aade6);
  --orb-soft: var(--sea, #4ecaf5);
  --orb-glow: color-mix(in srgb, var(--sea) 42%, transparent);
  --panel-bg: color-mix(in srgb, var(--surface) 92%, transparent);
  --stagger: 0.07s;

  position: fixed;
  inset: 0;
  z-index: 35;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: none;
  padding: 0 0 max(0.55rem, var(--safe-bottom));
}

.voice-hud[data-turn='listening'] {
  --orb: var(--sea-deep, #1aade6);
  --orb-soft: var(--sea, #4ecaf5);
  --orb-glow: color-mix(in srgb, var(--sea) 48%, transparent);
}

.voice-hud[data-turn='thinking'] {
  --orb: #3d8fa8;
  --orb-soft: #6eb8cc;
  --orb-glow: color-mix(in srgb, #6eb8cc 36%, transparent);
}

.voice-hud[data-turn='speaking'] {
  --orb: #1a9a82;
  --orb-soft: #3fd4b5;
  --orb-glow: color-mix(in srgb, #3fd4b5 44%, transparent);
}

.voice-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  padding: 0;
  margin: 0;
  cursor: pointer;
  pointer-events: auto;
  background: color-mix(in srgb, var(--ink) 18%, transparent);
  backdrop-filter: blur(10px) saturate(1.15);
  -webkit-backdrop-filter: blur(10px) saturate(1.15);
  overflow: hidden;
}

.ambient {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.55;
}

.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(48px);
  will-change: transform;
}

.b1 {
  width: min(55vw, 16rem);
  height: min(55vw, 16rem);
  left: 8%;
  top: 18%;
  background: color-mix(in srgb, var(--orb-soft) 45%, transparent);
  animation: drift-a 11s ease-in-out infinite alternate;
}

.b2 {
  width: min(62vw, 18rem);
  height: min(62vw, 18rem);
  right: 4%;
  bottom: 22%;
  background: color-mix(in srgb, var(--orb) 38%, transparent);
  animation: drift-b 13s ease-in-out infinite alternate;
}

.b3 {
  width: min(40vw, 11rem);
  height: min(40vw, 11rem);
  left: 42%;
  top: 8%;
  background: color-mix(in srgb, var(--orb-glow) 80%, transparent);
  animation: drift-c 9s ease-in-out infinite alternate;
}

.voice-panel {
  position: relative;
  z-index: 1;
  width: min(100%, 40rem);
  margin: 0 clamp(0.55rem, 2vw, 1rem);
  pointer-events: auto;
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: auto auto;
  grid-template-areas:
    'orb copy'
    'actions actions';
  gap: 0.65rem 1rem;
  padding: 1rem 1.1rem 1.05rem;
  border-radius: 1.65rem;
  border: 0.5px solid var(--bar-border);
  background: var(--panel-bg);
  backdrop-filter: var(--glass-blur, blur(20px));
  -webkit-backdrop-filter: var(--glass-blur, blur(20px));
  box-shadow:
    var(--glass-shine, inset 0 1px 0 rgba(255, 255, 255, 0.7)),
    0 -8px 40px color-mix(in srgb, var(--orb) 14%, transparent),
    0 20px 48px color-mix(in srgb, var(--ink) 12%, transparent);
  color: var(--ink);
  overflow: hidden;
  transform-origin: 50% 100%;
  transition:
    box-shadow 0.65s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 0.55s ease;
}

.panel-shimmer {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(
    115deg,
    transparent 38%,
    color-mix(in srgb, var(--orb-soft) 22%, transparent) 50%,
    transparent 62%
  );
  background-size: 220% 100%;
  animation: shimmer 4.8s ease-in-out infinite;
  opacity: 0.35;
}

.panel-glow {
  position: absolute;
  inset: -30% -10% auto;
  height: 70%;
  background: radial-gradient(ellipse 80% 70% at 22% 40%, var(--orb-glow), transparent 68%);
  pointer-events: none;
  opacity: 0.85;
  transition: opacity 0.6s ease, background 0.65s ease;
  animation: glow-pulse 3.2s ease-in-out infinite, panel-float 5.5s ease-in-out infinite;
}

.hud-item {
  animation: item-rise 0.72s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)) both;
  animation-delay: calc(var(--i, 0) * var(--stagger) + 0.1s);
}

.orb-stage {
  grid-area: orb;
  position: relative;
  width: 5.5rem;
  height: 5.5rem;
  border: 0;
  background: none;
  cursor: pointer;
  align-self: center;
  flex-shrink: 0;
}

.ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--orb-soft) 55%, transparent);
  animation: pulse-ring 2.4s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) infinite;
  transition: border-color 0.5s ease;
}

.r2 {
  animation-delay: 0.8s;
}

.r3 {
  animation-delay: 1.6s;
}

.orbit {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  opacity: 0;
  transition: opacity 0.45s ease;
  animation: spin 5s linear infinite;
}

.orbit i {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0.45rem;
  height: 0.45rem;
  margin: -0.22rem;
  border-radius: 50%;
  background: var(--orb-soft);
  box-shadow: 0 0 10px var(--orb-glow);
}

.orbit i:nth-child(1) {
  transform: rotate(0deg) translateX(2.35rem);
}
.orbit i:nth-child(2) {
  transform: rotate(120deg) translateX(2.35rem);
}
.orbit i:nth-child(3) {
  transform: rotate(240deg) translateX(2.35rem);
}

.orb-core {
  position: absolute;
  inset: 18%;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 28%, #fff 0%, var(--orb-soft) 38%, var(--orb) 100%);
  box-shadow:
    0 0 0 4px color-mix(in srgb, var(--orb-glow) 70%, transparent),
    0 10px 28px color-mix(in srgb, var(--orb) 38%, transparent);
  display: grid;
  place-items: center;
  animation: breathe 2.2s ease-in-out infinite;
  transition:
    inset 0.55s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)),
    box-shadow 0.55s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)),
    transform 0.55s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)),
    background 0.55s ease;
}

.glyph {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.22rem;
  opacity: 0;
  transform: scale(0.82) rotate(-6deg);
  transition:
    opacity 0.48s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 0.58s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1));
}

.glyph i {
  display: block;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
}

.listen {
  width: 52%;
  gap: 0.2rem;
}
.listen i {
  width: 0.24rem;
  height: 1.1rem;
  transform-origin: center bottom;
}

.think {
  gap: 0.38rem;
}
.think i {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
}

.speak {
  width: 58%;
  gap: 0.16rem;
}
.speak i {
  width: 0.22rem;
  height: 0.95rem;
  transform-origin: center bottom;
}

.voice-hud[data-turn='listening'] .listen,
.voice-hud[data-turn='thinking'] .think,
.voice-hud[data-turn='speaking'] .speak {
  opacity: 1;
  transform: scale(1) rotate(0deg);
}

.voice-hud[data-turn='listening'] .listen i {
  animation: bar 1.05s ease-in-out infinite;
}
.voice-hud[data-turn='listening'] .listen i:nth-child(1) { animation-delay: 0s; }
.voice-hud[data-turn='listening'] .listen i:nth-child(2) { animation-delay: 0.1s; height: 0.75rem; }
.voice-hud[data-turn='listening'] .listen i:nth-child(3) { animation-delay: 0.2s; height: 1.25rem; }
.voice-hud[data-turn='listening'] .listen i:nth-child(4) { animation-delay: 0.1s; height: 0.75rem; }
.voice-hud[data-turn='listening'] .listen i:nth-child(5) { animation-delay: 0s; }

.voice-hud[data-turn='listening'][data-lively='true'] .listen i {
  animation-duration: 0.48s;
}
.voice-hud[data-turn='listening'][data-lively='true'] .orb-core {
  animation-name: breathe-live;
  animation-duration: 0.82s;
}

.voice-hud[data-turn='thinking'] .think i {
  animation: dot 1.2s ease-in-out infinite;
}
.voice-hud[data-turn='thinking'] .think i:nth-child(1) { animation-delay: 0s; }
.voice-hud[data-turn='thinking'] .think i:nth-child(2) { animation-delay: 0.18s; }
.voice-hud[data-turn='thinking'] .think i:nth-child(3) { animation-delay: 0.36s; }
.voice-hud[data-turn='thinking'] .orbit {
  opacity: 1;
}
.voice-hud[data-turn='thinking'] .orb-core {
  animation-duration: 3s;
  inset: 22%;
}

.voice-hud[data-turn='speaking'] .speak i {
  animation: bar 0.58s ease-in-out infinite;
}
.voice-hud[data-turn='speaking'] .speak i:nth-child(1) { animation-delay: 0s; height: 0.55rem; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(2) { animation-delay: 0.07s; height: 0.9rem; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(3) { animation-delay: 0.14s; height: 1.15rem; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(4) { animation-delay: 0.05s; height: 0.8rem; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(5) { animation-delay: 0.11s; height: 0.6rem; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(6) { animation-delay: 0.03s; height: 0.95rem; }
.voice-hud[data-turn='speaking'] .speak i:nth-child(7) { animation-delay: 0.09s; height: 0.7rem; }
.voice-hud[data-turn='speaking'] .orb-core {
  animation-name: breathe-speak;
  animation-duration: 0.78s;
  inset: 14%;
}

.voice-copy {
  grid-area: copy;
  min-width: 0;
  align-self: center;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.status {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.15rem, 4.5vw, 1.45rem);
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.heard,
.hint,
.hud-error {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.35;
}

.heard {
  color: var(--ink);
  font-weight: 600;
}

.hint {
  color: var(--ink-soft);
}

.hud-error {
  color: #c4554a;
  font-size: 0.86rem;
}

.voice-actions {
  grid-area: actions;
  display: flex;
  gap: 0.55rem;
  width: 100%;
}

.btn {
  flex: 1;
  min-height: 2.85rem;
  border-radius: 999px;
  font-weight: 700;
  font-size: 0.92rem;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    transform 0.28s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)),
    background 0.35s ease,
    color 0.35s ease;
}

.btn:active {
  transform: scale(0.97);
}

.btn.stop {
  border: 0;
  background: var(--ink);
  color: var(--foam);
}

.btn.ready {
  border: 1px solid color-mix(in srgb, var(--orb) 35%, var(--bar-border));
  background: color-mix(in srgb, var(--sea-soft) 55%, var(--surface));
  color: var(--ink);
}

/* Transiciones de texto */
.phase-line-enter-active,
.phase-line-leave-active,
.heard-line-enter-active,
.heard-line-leave-active {
  transition:
    opacity 0.32s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 0.42s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1));
}

.phase-line-enter-from,
.phase-line-leave-to,
.heard-line-enter-from,
.heard-line-leave-to {
  opacity: 0;
  transform: translateY(0.45rem);
}

.btn-pop-enter-active,
.btn-pop-leave-active {
  transition:
    opacity 0.28s ease,
    transform 0.38s var(--ease-spring, cubic-bezier(0.28, 1.2, 0.42, 1)),
    max-width 0.38s ease;
}

.btn-pop-enter-from,
.btn-pop-leave-to {
  opacity: 0;
  transform: scale(0.88);
  max-width: 0;
}

@keyframes drift-a {
  from { transform: translate3d(0, 0, 0) scale(1); }
  to { transform: translate3d(6%, 5%, 0) scale(1.08); }
}

@keyframes drift-b {
  from { transform: translate3d(0, 0, 0) scale(1.04); }
  to { transform: translate3d(-5%, -4%, 0) scale(1); }
}

@keyframes drift-c {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(4%, 6%, 0); }
}

@keyframes panel-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}

@keyframes shimmer {
  0%, 100% { background-position: 120% 0; }
  50% { background-position: -20% 0; }
}

@keyframes glow-pulse {
  0%, 100% { opacity: 0.72; }
  50% { opacity: 0.95; }
}

@keyframes item-rise {
  from {
    opacity: 0;
    transform: translateY(1.1rem) scale(0.94);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes pulse-ring {
  0% {
    transform: scale(0.82);
    opacity: 0.55;
  }
  100% {
    transform: scale(1.28);
    opacity: 0;
  }
}

@keyframes breathe {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.035); }
}

@keyframes breathe-live {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.06); }
}

@keyframes breathe-speak {
  0%, 100% { transform: scale(1); }
  35% { transform: scale(1.08); }
  65% { transform: scale(1.02); }
}

@keyframes bar {
  0%, 100% { transform: scaleY(0.42); }
  50% { transform: scaleY(1); }
}

@keyframes dot {
  0%, 100% { transform: translateY(0); opacity: 0.45; }
  50% { transform: translateY(-0.28rem); opacity: 1; }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 420px) {
  .voice-panel {
    grid-template-columns: 1fr;
    grid-template-areas:
      'orb'
      'copy'
      'actions';
    justify-items: center;
    text-align: center;
    padding-top: 1.15rem;
  }

  .voice-copy {
    align-items: center;
  }

  .voice-actions {
    flex-direction: column-reverse;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ring,
  .orb-core,
  .glyph i,
  .blob,
  .voice-panel,
  .panel-shimmer,
  .panel-glow,
  .orbit {
    animation: none !important;
  }
  .hud-item {
    animation: none !important;
  }
  .glyph,
  .voice-backdrop {
    transition: none !important;
  }
  .phase-line-enter-active,
  .phase-line-leave-active,
  .heard-line-enter-active,
  .heard-line-leave-active,
  .btn-pop-enter-active,
  .btn-pop-leave-active {
    transition: none !important;
  }
}
</style>

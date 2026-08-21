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
    thinking: n ? `${n}, un momento…` : 'Entendiendo…',
    speaking: 'Gara está hablando',
    idle: 'Modo voz',
  }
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
    :data-turn="turn"
    :data-lively="lively"
    role="dialog"
    aria-modal="true"
    aria-label="Modo escucha"
  >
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
      <span class="core" aria-hidden="true">
        <span class="wave">
          <i /><i /><i /><i /><i />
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
            ? 'Un momento…'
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
  position: fixed;
  inset: 0;
  z-index: 35;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.85rem;
  padding: calc(1.2rem + var(--safe-top)) 1.25rem calc(1.6rem + var(--safe-bottom));
  background:
    radial-gradient(ellipse at 50% 38%, rgba(90, 180, 220, 0.22), transparent 55%),
    linear-gradient(180deg, #07141c 0%, #0b1a24 55%, #071016 100%);
  color: #e8f4fb;
  overflow: hidden;
}

.stage {
  position: relative;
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
.core {
  position: absolute;
  border-radius: 50%;
}

.ring {
  inset: 6%;
  border: 1.5px solid rgba(126, 224, 255, 0.35);
  animation: sonar 2.8s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) infinite;
}

.r2 {
  animation-delay: 0.9s;
}

.r3 {
  animation-delay: 1.8s;
}

.core {
  inset: 28%;
  background:
    radial-gradient(circle at 50% 42%, #7ee0ff 0%, #3ec8f5 38%, #1aade6 78%, #0d6fa3 100%);
  box-shadow:
    0 0 0 6px rgba(78, 202, 245, 0.18),
    0 12px 36px rgba(14, 120, 170, 0.45),
    0 0 40px rgba(78, 202, 245, 0.28);
  display: grid;
  place-items: center;
  animation: glow 2.6s ease-in-out infinite;
}

.wave {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  height: 42%;
  width: 46%;
}

.wave i {
  display: block;
  width: 0.28rem;
  height: 28%;
  border-radius: 999px;
  background: #f4fcff;
  opacity: 0.92;
  transform-origin: center;
  animation: bar 1.2s ease-in-out infinite;
}

.wave i:nth-child(1) { animation-delay: 0s; }
.wave i:nth-child(2) { animation-delay: 0.12s; height: 46%; }
.wave i:nth-child(3) { animation-delay: 0.24s; height: 72%; }
.wave i:nth-child(4) { animation-delay: 0.12s; height: 46%; }
.wave i:nth-child(5) { animation-delay: 0s; }

.voice-hud[data-turn='listening'] .ring {
  animation-duration: 2.2s;
}

.voice-hud[data-lively='true'] .ring {
  animation-duration: 1.35s;
  border-color: rgba(180, 242, 255, 0.55);
}

.voice-hud[data-lively='true'] .core {
  animation-duration: 0.9s;
  box-shadow:
    0 0 0 8px rgba(126, 224, 255, 0.28),
    0 12px 40px rgba(14, 120, 170, 0.5),
    0 0 56px rgba(126, 224, 255, 0.4);
}

.voice-hud[data-lively='true'] .wave i {
  animation-duration: 0.55s;
}

.voice-hud[data-turn='thinking'] .ring {
  animation-duration: 3.8s;
  opacity: 0.55;
}

.voice-hud[data-turn='thinking'] .core {
  animation-duration: 3.4s;
  filter: saturate(0.85);
}

.voice-hud[data-turn='thinking'] .wave i {
  animation-duration: 1.8s;
  opacity: 0.7;
}

.status {
  margin: 0.4rem 0 0;
  font-family: var(--font-display);
  font-size: clamp(1.6rem, 6vw, 2.4rem);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-align: center;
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
  color: #d7f3ff;
}

.hint {
  font-size: 0.92rem;
  color: rgba(200, 226, 238, 0.7);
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
}

.stop:active {
  transform: scale(0.98);
}

.ready {
  border: 0;
  background: none;
  color: #9ad8f2;
  font-weight: 700;
  font-size: 0.95rem;
  cursor: pointer;
  padding: 0.45rem 0.8rem;
  min-height: 2.6rem;
  touch-action: manipulation;
}

@keyframes sonar {
  0% {
    transform: scale(0.72);
    opacity: 0.55;
  }
  70% {
    opacity: 0.12;
  }
  100% {
    transform: scale(1.18);
    opacity: 0;
  }
}

@keyframes glow {
  0%, 100% {
    transform: scale(1);
    filter: brightness(1);
  }
  50% {
    transform: scale(1.04);
    filter: brightness(1.12);
  }
}

@keyframes bar {
  0%, 100% { transform: scaleY(0.45); }
  50% { transform: scaleY(1); }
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
  .wave i {
    animation: none;
  }
  .ring {
    opacity: 0.25;
  }
}
</style>

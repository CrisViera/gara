<script setup>
import { computed } from 'vue'
import { useAuth } from '../composables/useAuth.js'
import { useFeedback } from '../composables/useFeedback.js'
import { buildQuickExamples } from '../../../src/lib/quickExamples.js'

const emit = defineEmits(['done'])
const auth = useAuth()
const { user, links } = auth
const feedback = useFeedback()

const name = computed(() => String(user.value?.name || '').split(/\s+/)[0] || '')
const examples = computed(() => buildQuickExamples(links.value || {}))
const linkedCount = computed(() => Object.keys(links.value || {}).filter((k) => links.value[k]).length)

function skip() {
  feedback.haptic('light')
  emit('done')
}

function pickExample(text) {
  feedback.haptic('success')
  emit('done', { example: text })
}
</script>

<template>
  <div class="onboard">
    <div class="sheet">
      <div class="step">
        <h2>{{ name ? `Hola, ${name}` : 'Hola' }}</h2>
        <p class="lead">
          {{
            linkedCount
              ? 'Dime qué necesitas. Actúo en tus apps vinculadas.'
              : 'Empieza con una frase — el tiempo funciona sin vincular nada.'
          }}
        </p>
        <p class="hint">Prueba con una frase:</p>
        <div class="examples">
          <button
            v-for="ex in examples"
            :key="ex"
            type="button"
            class="chip"
            @click="pickExample(ex)"
          >
            {{ ex }}
          </button>
        </div>
        <button type="button" class="primary" @click="skip">Entrar al chat</button>
        <button v-if="!linkedCount" type="button" class="ghost" @click="emit('done', { openAccount: true })">
          Vincular apps
        </button>
        <button v-else type="button" class="ghost" @click="skip">Saltar</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.onboard {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  padding: 1.25rem;
  background: color-mix(in srgb, var(--foam, #f0f7fb) 72%, transparent);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  animation: veil-in var(--dur-med, 0.4s) var(--ease-out, ease) both;
}
.sheet {
  width: min(440px, 100%);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 1.5rem 1.35rem 1.25rem;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  color: var(--ink);
  animation: sheet-in var(--dur-enter, 0.55s) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1)) both;
}
.step {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.7rem;
  font-weight: 600;
}
.lead {
  margin: 0;
  color: var(--ink-soft);
  line-height: 1.45;
}
.hint {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--mist);
}
.examples {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.chip {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-btn);
  padding: 0.55rem 0.85rem;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
.primary,
.ghost {
  border: 0;
  border-radius: var(--radius-btn);
  padding: 0.75rem 1rem;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.primary {
  color: #fff;
  background: var(--sea-deep);
}
.ghost {
  color: var(--ink-soft);
  background: transparent;
}
@keyframes veil-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes sheet-in {
  from { opacity: 0; transform: translateY(18px) scale(0.98); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .onboard, .sheet { animation: none; }
}
</style>

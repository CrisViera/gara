<script setup>
import { computed } from 'vue'
import { buildQuickExamples } from '../../../src/lib/quickExamples.js'

const props = defineProps({
  name: { type: String, default: '' },
  offline: { type: Boolean, default: false },
  links: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['example'])

const headline = computed(() => {
  if (props.offline) return 'Sin red por ahora'
  if (props.name) return `¿Qué hacemos, ${props.name}?`
  return 'Dime qué necesitas'
})

const subtitle = computed(() => {
  if (props.offline) {
    return 'Tus mensajes se guardan y se envían en cuanto vuelva la conexión.'
  }
  return 'Apunto comida, lista, emociones y más — en tus apps.'
})

const examples = computed(() => buildQuickExamples(props.links))

function pick(text) {
  emit('example', text)
}
</script>

<template>
  <div class="thread-hero" :data-offline="offline">
    <div class="hero-logo" aria-hidden="true">
      <svg viewBox="0 0 32 32" width="72" height="72" role="img" aria-label="Gara">
        <defs>
          <linearGradient id="gara-sea" x1="8" y1="5" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop stop-color="#7ee0ff" />
            <stop offset="1" stop-color="#1aade6" />
          </linearGradient>
        </defs>
        <path
          fill="url(#gara-sea)"
          d="M10.4 5.8c5.2-2.4 13.2-1.6 16.6 3.4 3.2 4.6 2.1 11.4-2.4 14.8-3.1 2.4-7.6 3-11.6 1.7C8.8 24.4 5.6 20.8 5.4 16.2 5.2 11.4 7.2 7.4 10.4 5.8Z"
        />
        <circle cx="25.2" cy="25.4" r="4.35" fill="#1aade6" />
        <circle cx="29.15" cy="29.05" r="1.85" fill="#4ecaf5" />
        <path
          fill="none"
          stroke="#fff"
          stroke-width="2.35"
          stroke-linecap="round"
          d="M20.55 10.2c-1.25-1.45-3.15-2.35-5.25-2.35-3.75 0-6.75 2.9-6.75 7.05s3 7.05 6.75 7.05c2.1 0 4-.9 5.25-2.35"
        />
        <path
          fill="none"
          stroke="#fff"
          stroke-width="2.35"
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M15.5 15.95h5.55v4.35"
        />
      </svg>
    </div>
    <h2 class="hero-headline">{{ headline }}</h2>
    <p class="hero-sub">{{ subtitle }}</p>
    <div v-if="!offline" class="hero-examples">
      <button
        v-for="ex in examples"
        :key="ex"
        type="button"
        class="hero-chip"
        @click="pick(ex)"
      >
        {{ ex }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.thread-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  padding: 0 1rem 0.5rem;
  text-align: center;
  animation: hero-in var(--dur-enter, 0.45s) var(--ease-spring) both;
}
.hero-logo {
  display: grid;
  place-items: center;
  filter: drop-shadow(0 10px 28px color-mix(in srgb, var(--sea-deep) 14%, transparent));
}
.hero-headline {
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(1.45rem, 4.6vw, 1.75rem);
  font-weight: 600;
  letter-spacing: -0.018em;
  color: color-mix(in srgb, var(--ink) 94%, #000);
  line-height: 1.15;
}
.hero-sub {
  margin: 0;
  max-width: 22rem;
  font-size: 0.95rem;
  line-height: 1.45;
  color: var(--ink-soft);
}
.thread-hero[data-offline='true'] .hero-headline {
  color: var(--ink-soft);
}
.hero-examples {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  margin-top: 0.35rem;
}
.hero-chip {
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  color: var(--ink);
  border-radius: var(--radius-btn);
  padding: 0.5rem 0.85rem;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 650;
  cursor: pointer;
  transition:
    transform var(--dur-fast) var(--ease-press),
    border-color var(--dur-fast),
    background var(--dur-fast);
}
.hero-chip:active {
  transform: scale(var(--press-scale, 0.97));
}
.hero-chip:hover {
  border-color: color-mix(in srgb, var(--sea) 45%, var(--line));
  background: var(--sea-soft);
}
@keyframes hero-in {
  from {
    opacity: 0;
    transform: scale(0.94) translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .thread-hero {
    animation: none;
  }
}
</style>

<script setup>
defineProps({
  name: { type: String, default: '' },
  linkedCount: { type: Number, default: 0 },
  offline: { type: Boolean, default: false },
})
const emit = defineEmits(['action'])
</script>

<template>
  <div class="thread-hero" :data-offline="offline">
    <p class="brand">Gara</p>
    <h2 class="headline">
      {{
        offline
          ? 'Sin red por ahora'
          : name
            ? `${name}, aquí estoy`
            : 'Aquí estoy'
      }}
    </h2>
    <p class="lead">
      {{
        offline
          ? 'Puedes escribir igual: lo guardo y lo envío cuando vuelva la conexión.'
          : linkedCount
            ? 'Dime qué apuntamos, consultamos o abrimos. Yo me encargo del resto.'
            : 'Vincula una app y empiezo a mover Mindra, iGym o QueFalta por ti.'
      }}
    </p>
    <div v-if="!offline" class="hero-actions">
      <button
        v-if="!linkedCount"
        type="button"
        class="cta"
        @click="emit('action', 'account')"
      >
        Vincular una app
      </button>
      <button type="button" class="cta ghost" @click="emit('action', 'voice')">
        Hablar conmigo
      </button>
    </div>
    <button v-else type="button" class="cta" @click="emit('action', 'retry')">
      Reintentar envíos
    </button>
  </div>
</template>

<style scoped>
.thread-hero {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  padding: 1.35rem 0.35rem 0.85rem;
  animation: hero-in var(--dur-enter, 0.45s) var(--ease-spring) both;
}
.brand {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2rem, 7vw, 2.55rem);
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 0.95;
  color: var(--sea-deep);
}
.headline {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.15rem, 3.6vw, 1.35rem);
  font-weight: 600;
  color: var(--ink);
  letter-spacing: -0.02em;
}
.lead {
  margin: 0;
  max-width: 28rem;
  color: var(--ink-soft);
  font-size: 0.95rem;
  line-height: 1.45;
}
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.35rem;
}
.cta {
  border: 0;
  border-radius: var(--radius-btn);
  padding: 0.55rem 0.95rem;
  font: inherit;
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
  color: #fff;
  background: var(--sea-deep);
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-press);
}
.cta.ghost {
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--line);
}
.cta:active {
  transform: scale(var(--press-scale, 0.96));
}
.thread-hero[data-offline='true'] .brand {
  color: var(--mist);
}
@keyframes hero-in {
  from {
    opacity: 0;
    transform: scale(0.88);
    filter: blur(5px);
  }
  to {
    opacity: 1;
    transform: none;
    filter: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .thread-hero {
    animation: none;
  }
}
</style>

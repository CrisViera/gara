<script setup>
defineProps({
  kind: { type: String, default: 'privacy' },
  doc: { type: Object, required: true },
})

const emit = defineEmits(['close', 'switch'])
</script>

<template>
  <div class="legal" role="dialog" aria-modal="true" :aria-label="doc.title">
    <button class="scrim" type="button" aria-label="Cerrar" @click="emit('close')" />
    <article class="sheet">
      <header>
        <div class="tabs">
          <button type="button" :data-on="kind === 'privacy'" @click="emit('switch', 'privacy')">
            Privacidad
          </button>
          <button type="button" :data-on="kind === 'cookies'" @click="emit('switch', 'cookies')">
            Cookies
          </button>
        </div>
        <button type="button" class="x" aria-label="Cerrar" @click="emit('close')">Cerrar</button>
      </header>
      <h2>{{ doc.title }}</h2>
      <p class="when">Actualizado el {{ doc.updated }}</p>
      <section v-for="s in doc.sections" :key="s.heading">
        <h3>{{ s.heading }}</h3>
        <p>{{ s.body }}</p>
      </section>
    </article>
  </div>
</template>

<style scoped>
.legal {
  position: fixed;
  inset: 0;
  z-index: 55;
  display: grid;
  place-items: end center;
}
.scrim {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(8, 18, 24, 0.45);
}
.sheet {
  position: relative;
  z-index: 1;
  width: min(100%, 40rem);
  max-height: min(88dvh, 40rem);
  overflow: auto;
  background: var(--surface);
  color: var(--ink);
  border-radius: 1.2rem 1.2rem 0 0;
  padding: 1.1rem 1.15rem calc(1.2rem + var(--safe-bottom, 0px));
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.18);
}
header {
  display: flex;
  justify-content: space-between;
  gap: 0.6rem;
  align-items: center;
}
.tabs {
  display: flex;
  gap: 0.35rem;
}
.tabs button,
.x {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.35rem 0.75rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.2s var(--ease-spring, cubic-bezier(0.22, 1.35, 0.36, 1)),
    background 0.2s ease, border-color 0.2s ease;
}
.tabs button:active,
.x:active {
  transform: scale(0.96);
}
.tabs button[data-on='true'] {
  background: var(--sea-soft);
  border-color: var(--sea);
}
h2 {
  margin: 0.85rem 0 0.2rem;
  font-family: var(--font-display);
  font-size: 1.35rem;
}
.when,
section p {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.9rem;
  line-height: 1.45;
}
section {
  margin-top: 0.85rem;
  animation: rise-in var(--dur-enter, 0.45s) var(--ease-spring, cubic-bezier(0.22, 1.35, 0.36, 1)) both;
}
section:nth-of-type(1) { animation-delay: 0.05s; }
section:nth-of-type(2) { animation-delay: 0.1s; }
section:nth-of-type(3) { animation-delay: 0.15s; }
section:nth-of-type(4) { animation-delay: 0.2s; }
section:nth-of-type(5) { animation-delay: 0.25s; }
@keyframes rise-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  section {
    animation: none;
  }
}
h3 {
  margin: 0 0 0.25rem;
  font-size: 0.95rem;
}
</style>

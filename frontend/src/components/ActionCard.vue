<script setup>
defineProps({
  card: { type: Object, default: null },
  undo: { type: Object, default: null },
  undoing: { type: Boolean, default: false },
  undone: { type: Boolean, default: false },
})

const emit = defineEmits(['undo', 'confirm', 'option'])
</script>

<template>
  <div v-if="card" class="card" :data-type="card.type" :data-undone="undone">
    <header>
      <span class="app">{{ card.app }}</span>
      <span class="title">{{ card.title }}</span>
    </header>
    <p v-if="card.body && card.type !== 'clarify'" class="body">{{ card.body }}</p>
    <ul v-if="card.items?.length" class="items">
      <li v-for="(item, i) in card.items" :key="i">{{ item }}</li>
    </ul>
    <a
      v-if="card.openUrl"
      class="open"
      :href="card.openUrl"
      target="_blank"
      rel="noopener noreferrer"
    >
      Abrir {{ card.openLabel || card.app }}
    </a>
    <div v-if="card.options?.length" class="options">
      <button
        v-for="opt in card.options"
        :key="opt"
        type="button"
        class="chip"
        @click="emit('option', opt)"
      >
        {{ opt }}
      </button>
    </div>
    <button
      v-if="undo && !undone"
      type="button"
      class="undo"
      :disabled="undoing"
      @click="emit('undo')"
    >
      {{ undoing ? 'Deshaciendo…' : undo.label || 'Deshacer' }}
    </button>
    <p v-else-if="undone" class="undone-label">Deshecho</p>
  </div>
</template>

<style scoped>
.card {
  margin-top: 0.55rem;
  padding: 0.7rem 0.8rem 0.65rem;
  border-radius: 1rem;
  background: color-mix(in srgb, var(--sea-soft, #e5f3fb) 80%, white);
  border: 1px solid var(--line);
  text-align: left;
  animation: card-in 0.48s cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: var(--in-delay, 0ms);
  transition:
    opacity 0.4s ease,
    transform 0.4s ease,
    filter 0.4s ease,
    border-color 0.25s ease,
    background 0.25s ease;
}
.card[data-undone='true'] {
  opacity: 0.55;
  transform: scale(0.985);
  filter: grayscale(0.4);
}
header {
  display: flex;
  gap: 0.45rem;
  align-items: baseline;
  flex-wrap: wrap;
}
.app {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sea-deep);
}
.title {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink);
}
.body {
  margin: 0.35rem 0 0;
  font-size: 0.88rem;
  line-height: 1.4;
  color: var(--ink-soft);
}
.items {
  margin: 0.4rem 0 0;
  padding: 0 0 0 1rem;
  color: var(--ink);
  font-size: 0.88rem;
}
.items li {
  animation: rise 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.items li:nth-child(2) { animation-delay: 0.05s; }
.items li:nth-child(3) { animation-delay: 0.1s; }
.items li:nth-child(4) { animation-delay: 0.15s; }
.open {
  display: inline-block;
  margin-top: 0.45rem;
  font-weight: 700;
  color: var(--sea-deep);
  text-decoration: none;
  transition: transform 0.18s ease, color 0.18s ease;
}
.options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}
.chip {
  border: 1px solid var(--line);
  background: var(--surface, #fff);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.35rem 0.75rem;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.18s ease, background 0.18s ease, border-color 0.18s ease;
}
.chip.yes {
  background: var(--sea-deep);
  color: #fff;
  border-color: transparent;
}
.chip:active {
  transform: scale(0.96);
}
.undo,
.undone-label {
  margin-top: 0.5rem;
  font-size: 0.78rem;
  font-weight: 700;
}
.undo {
  border: 0;
  background: none;
  color: var(--mist);
  cursor: pointer;
  padding: 0.2rem 0;
  transition: color 0.18s ease, transform 0.18s ease;
}
.undo:active:not(:disabled) {
  transform: scale(0.97);
}
.undone-label {
  color: var(--mist);
  animation: rise 0.35s ease both;
}
@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@media (hover: hover) and (pointer: fine) {
  .chip:hover {
    transform: translateY(-1px);
    border-color: var(--sea);
  }
  .open:hover {
    color: var(--ink);
  }
  .undo:hover:not(:disabled) {
    color: var(--sea-deep);
  }
}
@media (prefers-reduced-motion: reduce) {
  .card,
  .items li,
  .undone-label {
    animation: none;
  }
  .card,
  .chip,
  .open,
  .undo {
    transition: none;
  }
}
</style>

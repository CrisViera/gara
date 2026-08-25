<script setup>
import { useFeedback } from '../composables/useFeedback.js'

const { toasts, dismiss } = useFeedback()
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <TransitionGroup name="toast">
      <button
        v-for="t in toasts"
        :key="t.id"
        type="button"
        class="toast"
        :data-tone="t.tone"
        @click="dismiss(t.id)"
      >
        {{ t.text }}
      </button>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  left: 50%;
  bottom: calc(1.1rem + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 90;
  display: flex;
  flex-direction: column-reverse;
  gap: 0.4rem;
  width: min(22rem, calc(100vw - 1.5rem));
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  border: 1px solid var(--bar-border, var(--line));
  background: var(--bar-bg, var(--surface));
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  color: var(--ink);
  border-radius: var(--radius-btn, 999px);
  padding: 0.72rem 1rem;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 650;
  line-height: 1.3;
  text-align: center;
  box-shadow: var(--shadow), var(--glass-shine, none);
  cursor: pointer;
}
.toast[data-tone='ok'] {
  border-color: color-mix(in srgb, #2f7d57 35%, var(--line));
  color: color-mix(in srgb, #2f7d57 55%, var(--ink));
}
.toast[data-tone='warn'] {
  border-color: color-mix(in srgb, #c4554a 35%, var(--line));
  color: color-mix(in srgb, #c4554a 50%, var(--ink));
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.2);
  clip-path: circle(0% at 50% 100%);
  filter: blur(4px);
}
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity var(--dur-med, 0.32s) var(--ease-out),
    transform 0.5s var(--ease-spring, cubic-bezier(0.22, 1.25, 0.36, 1)),
    clip-path 0.5s var(--ease-spring, cubic-bezier(0.22, 1.25, 0.36, 1)),
    filter 0.32s ease;
}
@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active {
    transition: opacity 0.15s ease;
  }
  .toast-enter-from,
  .toast-leave-to {
    transform: none;
    clip-path: none;
    filter: none;
  }
}
</style>

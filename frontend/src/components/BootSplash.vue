<script setup>
import { onMounted, ref } from 'vue'

const shown = ref(false)
onMounted(() => {
  requestAnimationFrame(() => {
    shown.value = true
  })
})
</script>

<template>
  <div class="boot" :data-ready="shown" role="status" aria-live="polite" aria-label="Cargando Gara">
    <div class="boot-fx" aria-hidden="true">
      <span class="orb o1" />
      <span class="orb o2" />
      <span class="orb o3" />
    </div>
    <div class="boot-mark">
      <p class="boot-brand">Gara</p>
      <span class="boot-sheen" aria-hidden="true" />
    </div>
    <div class="boot-wave" aria-hidden="true">
      <i /><i /><i /><i /><i />
    </div>
    <p class="boot-lead">Un momento…</p>
  </div>
</template>

<style scoped>
.boot {
  position: relative;
  isolation: isolate;
  min-height: 100%;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.85rem;
  overflow: hidden;
  text-align: center;
  color: var(--ink-soft);
  background: var(--app-wash);
}
.boot-fx {
  position: absolute;
  inset: -20%;
  z-index: 0;
  pointer-events: none;
}
.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(48px);
  opacity: 0.45;
  animation: orb-drift 7s ease-in-out infinite alternate;
}
.o1 {
  width: min(58vw, 280px);
  height: min(58vw, 280px);
  left: 8%;
  top: 18%;
  background: color-mix(in srgb, var(--sea) 55%, transparent);
}
.o2 {
  width: min(70vw, 340px);
  height: min(70vw, 340px);
  right: 0%;
  bottom: 12%;
  background: color-mix(in srgb, var(--sea-deep) 35%, transparent);
  animation-delay: -2.2s;
  animation-duration: 9s;
}
.o3 {
  width: min(42vw, 200px);
  height: min(42vw, 200px);
  left: 42%;
  top: 58%;
  background: color-mix(in srgb, #ffffff 40%, var(--sky));
  animation-delay: -4s;
  animation-duration: 8s;
}
.boot-mark {
  position: relative;
  z-index: 1;
  opacity: 0;
  transform: scale(0.16);
  clip-path: circle(0% at 50% 50%);
  filter: blur(8px);
  transition:
    opacity 0.55s var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 0.85s var(--ease-spring, cubic-bezier(0.22, 1.25, 0.36, 1)),
    clip-path 0.85s var(--ease-spring, cubic-bezier(0.22, 1.25, 0.36, 1)),
    filter 0.55s ease;
}
.boot[data-ready='true'] .boot-mark {
  opacity: 1;
  transform: scale(1);
  clip-path: circle(160% at 50% 50%);
  filter: none;
}
.boot-brand {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2.6rem, 10vw, 3.4rem);
  font-weight: 700;
  letter-spacing: -0.045em;
  line-height: 0.95;
  color: var(--sea-deep);
  background: linear-gradient(
    120deg,
    var(--sea-deep) 0%,
    var(--sea) 42%,
    var(--sea-deep) 78%,
    color-mix(in srgb, var(--sea) 70%, #fff) 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: brand-shine 3.6s ease-in-out infinite;
}
.boot-sheen {
  position: absolute;
  inset: 35% -8% auto;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--sea) 70%, transparent),
    transparent
  );
  opacity: 0.7;
  animation: sheen-pulse 2.4s ease-in-out infinite;
}
.boot-wave {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  gap: 0.28rem;
  height: 1.1rem;
  opacity: 0;
  transform: translateY(8px);
  transition:
    opacity 0.55s var(--ease-out) 0.18s,
    transform 0.65s var(--ease-spring) 0.18s;
}
.boot[data-ready='true'] .boot-wave {
  opacity: 1;
  transform: none;
}
.boot-wave i {
  display: block;
  width: 0.28rem;
  height: 0.35rem;
  border-radius: 999px;
  background: var(--sea-deep);
  animation: wave 1.05s ease-in-out infinite;
}
.boot-wave i:nth-child(2) {
  animation-delay: 0.1s;
}
.boot-wave i:nth-child(3) {
  animation-delay: 0.2s;
}
.boot-wave i:nth-child(4) {
  animation-delay: 0.3s;
}
.boot-wave i:nth-child(5) {
  animation-delay: 0.4s;
}
.boot-lead {
  position: relative;
  z-index: 1;
  margin: 0;
  font-size: 0.95rem;
  font-weight: 650;
  letter-spacing: 0.01em;
  opacity: 0;
  transform: translateY(8px);
  transition:
    opacity 0.55s var(--ease-out) 0.28s,
    transform 0.65s var(--ease-spring) 0.28s;
}
.boot[data-ready='true'] .boot-lead {
  opacity: 0.85;
  transform: none;
}

@keyframes orb-drift {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(4%, -5%, 0) scale(1.08);
  }
}
@keyframes brand-shine {
  0%,
  100% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
}
@keyframes sheen-pulse {
  0%,
  100% {
    opacity: 0.25;
    transform: scaleX(0.55);
  }
  50% {
    opacity: 0.85;
    transform: scaleX(1);
  }
}
@keyframes wave {
  0%,
  100% {
    height: 0.35rem;
    opacity: 0.45;
  }
  50% {
    height: 1rem;
    opacity: 1;
  }
}

html[data-ui='material'] .boot-brand {
  -webkit-text-fill-color: var(--sea-deep);
  background: none;
  animation: none;
}
html[data-ui='material'] .boot-sheen {
  display: none;
}
html[data-ui='material'] .orb {
  filter: blur(36px);
  opacity: 0.28;
}

@media (prefers-reduced-motion: reduce) {
  .orb,
  .boot-brand,
  .boot-sheen,
  .boot-wave i {
    animation: none;
  }
  .boot-mark,
  .boot-wave,
  .boot-lead {
    transition: opacity 0.2s ease;
    transform: none;
    clip-path: none;
    filter: none;
  }
  .boot[data-ready='true'] .boot-mark,
  .boot[data-ready='true'] .boot-wave,
  .boot[data-ready='true'] .boot-lead {
    opacity: 1;
  }
}
</style>

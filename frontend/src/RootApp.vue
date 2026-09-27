<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import App from './App.vue'
import OlivitoApp from './OlivitoApp.vue'
import { useOlivitoNav } from './composables/useOlivitoNav.js'
import { isDadoHost } from './lib/dadoHost.js'

const standalone = isDadoHost()
const { view, goGara, syncFromLocation } = useOlivitoNav()

function onPopState() {
  syncFromLocation()
}

onMounted(() => {
  syncFromLocation()
  window.addEventListener('popstate', onPopState)
})

onBeforeUnmount(() => {
  window.removeEventListener('popstate', onPopState)
})
</script>

<template>
  <div class="root-shell" :data-view="standalone ? 'olivito' : view">
    <div v-if="standalone" class="layer olivito-layer">
      <OlivitoApp />
    </div>
    <template v-else>
      <div class="layer gara-layer" :data-active="view === 'gara'">
        <App />
      </div>

      <Transition name="olivito-swap">
        <div v-if="view === 'olivito'" key="olivito" class="layer olivito-layer">
          <OlivitoApp @back="goGara()" />
        </div>
      </Transition>
    </template>
  </div>
</template>

<style scoped>
.root-shell {
  position: fixed;
  inset: 0;
  overflow: hidden;
}

.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
  box-sizing: border-box;
}

.gara-layer {
  z-index: 1;
  transition:
    opacity 0.45s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.55s cubic-bezier(0.22, 1, 0.36, 1),
    filter 0.45s ease;
}

.gara-layer[data-active='false'] {
  opacity: 0.35;
  transform: scale(0.94);
  filter: blur(8px);
  pointer-events: none;
}

.olivito-layer {
  z-index: 5;
}

.olivito-swap-enter-active,
.olivito-swap-leave-active {
  transition:
    opacity 0.48s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.55s cubic-bezier(0.22, 1.15, 0.36, 1);
}

.olivito-swap-enter-from {
  opacity: 0;
  transform: translateY(18%) scale(0.92);
}

.olivito-swap-leave-to {
  opacity: 0;
  transform: translateY(12%) scale(1.04);
}
</style>

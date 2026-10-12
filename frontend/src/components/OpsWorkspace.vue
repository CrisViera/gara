<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import AnalyticsDashboard from './AnalyticsDashboard.vue'
import OpenaiSpendDashboard from './OpenaiSpendDashboard.vue'
import SecurityDashboard from './SecurityDashboard.vue'
import HostDashboard from './HostDashboard.vue'
import HouseDashboard from './HouseDashboard.vue'
import OpsNav from './OpsNav.vue'
import { useAuth } from '../composables/useAuth.js'
import '../styles/ops-shell.css'

const props = defineProps({
  panel: { type: String, default: '' },
  crowdsecTone: { type: String, default: 'idle' },
  hostTone: { type: String, default: 'idle' },
  openaiTone: { type: String, default: 'idle' },
  houseTone: { type: String, default: 'idle' },
})

const emit = defineEmits(['go', 'close'])
const auth = useAuth()

const panes = {
  analytics: AnalyticsDashboard,
  security: SecurityDashboard,
  host: HostDashboard,
  openai: OpenaiSpendDashboard,
  house: HouseDashboard,
}

const dir = ref('ops-next')
const sliding = ref(false)
const open = computed(() => Boolean(props.panel && panes[props.panel]))

const panels = computed(() => {
  const list = []
  if (auth.canViewAnalytics.value) list.push('analytics')
  if (auth.canViewCrowdsec.value) list.push('security', 'host')
  if (auth.canViewOpenaiSpend.value) list.push('openai')
  if (auth.canViewCrowdsec.value || auth.canViewOpenaiSpend.value || auth.canViewAnalytics.value) {
    list.push('house')
  }
  return list
})

const workspaceLevel = computed(() => {
  if (props.panel === 'security') return props.crowdsecTone
  if (props.panel === 'host') return props.hostTone
  if (props.panel === 'openai') return props.openaiTone
  if (props.panel === 'house') return props.houseTone
  return 'idle'
})

watch(
  () => props.panel,
  (to, from) => {
    if (from && to && from !== to) {
      const a = panels.value.indexOf(from)
      const b = panels.value.indexOf(to)
      dir.value = b >= a ? 'ops-next' : 'ops-prev'
      sliding.value = true
      return
    }
    sliding.value = false
  },
)

function goShift(delta) {
  const i = panels.value.indexOf(props.panel)
  const next = panels.value[i + delta]
  if (next) emit('go', next)
}

function onKey(e) {
  if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return
  if (e.key === 'Escape') {
    emit('close')
    return
  }
  if (e.key === 'ArrowLeft') goShift(-1)
  if (e.key === 'ArrowRight') goShift(1)
}

const swipe = { on: false, x: 0, y: 0 }

function swipeStart(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (e.target?.closest?.('input, textarea, select, button, a, .ops-nav')) return
  swipe.on = true
  swipe.x = e.clientX
  swipe.y = e.clientY
  window.addEventListener('pointerup', swipeEnd, { once: true })
  window.addEventListener('pointercancel', swipeCancel, { once: true })
}

function swipeCancel() {
  swipe.on = false
  window.removeEventListener('pointerup', swipeEnd)
}

function swipeEnd(e) {
  window.removeEventListener('pointercancel', swipeCancel)
  if (!swipe.on) return
  swipe.on = false
  const dx = e.clientX - swipe.x
  const dy = e.clientY - swipe.y
  if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.15) return
  goShift(dx < 0 ? 1 : -1)
}

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Transition name="ops-workspace">
    <div
      v-if="open"
      class="ops-workspace"
      :data-level="workspaceLevel"
      role="dialog"
      aria-modal="true"
      aria-label="Administración"
    >
      <header class="ops-chrome">
        <OpsNav
          :current="panel"
          :crowdsec-tone="crowdsecTone"
          :host-tone="hostTone"
          :openai-tone="openaiTone"
          :house-tone="houseTone"
          @go="emit('go', $event)"
          @close="emit('close')"
        />
        <button type="button" class="ops-close" aria-label="Cerrar" @click="emit('close')">✕</button>
      </header>

      <div class="ops-stage" @pointerdown="swipeStart">
        <Transition :name="dir" :css="sliding">
          <KeepAlive>
            <component
              :is="panes[panel]"
              :key="panel"
              embedded
              open
            />
          </KeepAlive>
        </Transition>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.ops-chrome {
  position: relative;
  z-index: 5;
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  flex-shrink: 0;
  padding: calc(0.75rem + env(safe-area-inset-top, 0px)) clamp(1rem, 3vw, 2.75rem) 0.45rem;
}

.ops-close {
  flex-shrink: 0;
  width: 2.75rem;
  height: 2.75rem;
  border: 1px solid var(--line);
  background: var(--surface);
  border-radius: 0.75rem;
  font-weight: 700;
  font-size: 1.1rem;
  color: var(--ink);
  cursor: pointer;
  font-family: inherit;
  transition:
    background 0.22s var(--ease-out, ease),
    border-color 0.22s var(--ease-out, ease),
    transform 0.22s var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1));
}

@media (hover: hover) and (pointer: fine) {
  .ops-close:hover {
    background: var(--sea-soft);
    border-color: var(--sea);
  }
}

.ops-close:active {
  transform: scale(0.96);
}

.ops-stage {
  position: relative;
  z-index: 1;
  display: grid;
  align-content: start;
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 0.35rem clamp(1rem, 3vw, 2.75rem) calc(clamp(1.5rem, 3vw, 2.5rem) + env(safe-area-inset-bottom, 0px));
  touch-action: pan-y;
}

.ops-stage > * {
  grid-area: 1 / 1;
  min-width: 0;
}

.ops-stage :deep(.analytics-shell),
.ops-stage :deep(.ops-shell) {
  grid-area: 1 / 1;
  width: 100%;
}

@media (prefers-reduced-motion: reduce) {
  .ops-close {
    transition: none;
  }
}
</style>

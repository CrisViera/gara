<script setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue'
import { fetchHostMetrics } from '../api/gara.js'
import { ensurePushSubscription } from '../composables/usePush.js'
import '../styles/ops-shell.css'

const props = defineProps({
  open: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])

const loading = ref(false)
const error = ref('')
const view = ref(null)
const pushState = ref('')
const pushBusy = ref(false)
let timer

const tone = computed(() => view.value?.tone || { level: 'idle', title: '', detail: '' })
const current = computed(() => view.value?.current || null)

const meters = computed(() => {
  const now = current.value
  const history = view.value?.history || []
  return [
    meter('CPU', now?.cpu, history.map((p) => p.cpu), 'cpu', [95, 95]),
    meter('RAM', now?.mem?.pct, history.map((p) => p.mem), 'ram', [75, 85, 93]),
    meter('Disco', now?.disk?.pct, history.map((p) => p.disk), 'disk', [70, 80, 90]),
    meter('Swap', now?.mem?.swapTotal ? now?.mem?.swapPct : 0, history.map((p) => p.swap), 'swap', [40, 40, 70]),
  ]
})

function meter(label, value, series, key, [alertAt, warnAt, critAt] = []) {
  const n = value == null || Number.isNaN(Number(value)) ? null : Number(value)
  let level = 'ok'
  if (n != null && critAt != null && n >= critAt) level = 'critical'
  else if (n != null && warnAt != null && n >= warnAt) level = 'warning'
  else if (n != null && alertAt != null && n >= alertAt) level = 'alert'
  return {
    key,
    label,
    value: n,
    level,
    series: series.map((v) => (v == null ? 0 : Math.max(0, Math.min(100, Number(v))))),
  }
}

function fmtBytes(n) {
  const v = Number(n) || 0
  if (v >= 1024 ** 3) return `${(v / 1024 ** 3).toFixed(1)} GB`
  if (v >= 1024 ** 2) return `${Math.round(v / 1024 ** 2)} MB`
  return `${Math.round(v / 1024)} KB`
}

function scale(value) {
  const n = value == null ? 0 : Math.max(0, Math.min(100, Number(value)))
  return `scaleX(${n / 100})`
}

function scaleY(value) {
  return `scaleY(${Math.max(0.04, Number(value) / 100)})`
}

function stopPoll() {
  clearInterval(timer)
  timer = null
}

async function load({ silent = false } = {}) {
  if (!silent) loading.value = true
  error.value = ''
  try {
    view.value = await fetchHostMetrics()
  } catch (err) {
    error.value = err.message || 'No pude leer el servidor'
  } finally {
    loading.value = false
  }
}

function startPoll() {
  stopPoll()
  timer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return
    load({ silent: true })
  }, 2000)
}

function arm(silent = false) {
  load({ silent })
  startPoll()
}

watch(
  () => props.open,
  (open) => {
    stopPoll()
    if (open) arm(Boolean(view.value))
  },
  { immediate: true },
)

onActivated(() => {
  if (!props.open) return
  startPoll()
  if (view.value) load({ silent: true })
})
onDeactivated(stopPoll)
onUnmounted(stopPoll)

async function armPush() {
  pushBusy.value = true
  pushState.value = ''
  try {
    if (typeof Notification === 'undefined') {
      pushState.value = 'Este navegador no admite avisos.'
      return
    }
    const perm = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()
    if (perm !== 'granted') {
      pushState.value = 'Sin permiso, no puedo avisarte con la app cerrada.'
      return
    }
    const result = await ensurePushSubscription()
    pushState.value = result.ok
      ? 'Avisos activos. Llegan aunque Gara esté cerrada.'
      : 'No pude registrar el aviso en este dispositivo.'
  } catch (err) {
    pushState.value = err.message || 'No pude activar los avisos.'
  } finally {
    pushBusy.value = false
  }
}
</script>

<template>
  <section class="ops-shell" :class="{ embedded }" aria-labelledby="host-title">
    <header class="head">
      <div>
        <h2 id="host-title">Servidor</h2>
        <p class="sub">Consumo del VPS en directo. Si se pasa, te aviso aunque Gara esté cerrada.</p>
      </div>
      <div class="head-actions">
        <span v-if="current" class="live" :data-level="tone.level">En directo</span>
        <button v-if="!embedded" type="button" class="close" aria-label="Cerrar" @click="emit('close')">✕</button>
      </div>
    </header>

    <p v-if="tone.title" class="tone-banner" :data-level="tone.level">
      <strong>{{ tone.title }}</strong>
      <span>{{ tone.detail }}</span>
    </p>

    <p v-if="loading && !current" class="state">Leyendo el servidor…</p>
    <p v-else-if="error && !current" class="error">{{ error }}</p>

    <template v-else-if="current">
      <div class="meters">
        <article v-for="item in meters" :key="item.key" class="meter">
          <header>
            <span>{{ item.label }}</span>
            <strong>{{ item.value == null ? '—' : `${item.value}%` }}</strong>
          </header>
          <div class="track" :aria-label="`${item.label} ${item.value == null ? 'sin dato' : item.value + ' por ciento'}`">
            <i class="fill" :data-level="item.level" :style="{ transform: scale(item.value) }" />
          </div>
          <div class="spark" aria-hidden="true">
            <i
              v-for="(point, index) in item.series"
              :key="`${item.key}-${index}`"
              :style="{ transform: scaleY(point) }"
            />
          </div>
        </article>
      </div>

      <div class="facts">
        <span>RAM {{ fmtBytes(current.mem?.used) }} de {{ fmtBytes(current.mem?.total) }}</span>
        <span>Libre {{ fmtBytes(current.mem?.available) }}</span>
        <span>Disco {{ fmtBytes(current.disk?.used) }} de {{ fmtBytes(current.disk?.total) }}</span>
        <span>Carga {{ current.load?.m1 }} · {{ current.cores }} núcleos</span>
      </div>

      <div class="push-row">
        <button type="button" class="primary" :disabled="pushBusy" @click="armPush">
          Avisarme si se llena
        </button>
        <p v-if="pushState">{{ pushState }}</p>
        <p v-else>El aviso sale del servidor, no de esta pestaña. Vale con la app en segundo plano o cerrada.</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.live {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-soft);
}

.live::before {
  content: '';
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--sea);
  animation: live-dot 1.4s cubic-bezier(0.77, 0, 0.175, 1) infinite alternate;
}

.live[data-level='warning']::before { background: #c48a2a; }
.live[data-level='critical']::before { background: #c4554a; }

.meters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.meter {
  min-width: 0;
  padding: 0.9rem 1rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 1rem;
  background: var(--surface);
}

.meter header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 0.55rem;
  font-size: 0.92rem;
}

.meter header strong {
  font-variant-numeric: tabular-nums;
  font-size: 1.15rem;
}

.track {
  height: 0.5rem;
  border-radius: 99px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
  overflow: hidden;
}

.fill {
  display: block;
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: var(--sea);
  transition: transform 180ms cubic-bezier(0.23, 1, 0.32, 1);
}

.fill[data-level='alert'] { background: color-mix(in srgb, var(--sea) 70%, #c48a2a); }
.fill[data-level='warning'] { background: #c48a2a; }
.fill[data-level='critical'] { background: #c4554a; }

.spark {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 46px;
  margin-top: 0.7rem;
}

.spark i {
  flex: 1 1 0;
  height: 100%;
  min-width: 0;
  transform-origin: center bottom;
  border-radius: 2px 2px 0 0;
  background: color-mix(in srgb, var(--sea) 55%, transparent);
  transition: transform 180ms cubic-bezier(0.23, 1, 0.32, 1);
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.9rem;
  margin: 0.9rem 0 0;
  color: var(--ink-soft);
  font-size: 0.86rem;
}

.push-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1rem;
}

.push-row p {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.88rem;
  flex: 1 1 16rem;
}

@media (max-width: 720px) {
  .meters { grid-template-columns: 1fr; }
}

@media (prefers-reduced-motion: reduce) {
  .live::before { animation: none; }
  .fill, .spark i { transition: none; }
}

@keyframes live-dot {
  from { opacity: 0.35; }
  to { opacity: 1; }
}
</style>

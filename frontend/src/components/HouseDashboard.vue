<script setup>
import { computed, onActivated, onMounted, onUnmounted, ref } from 'vue'
import { fetchOpsStatus } from '../api/gara.js'
import '../styles/ops-shell.css'

defineProps({
  open: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])

const APP_NAMES = {
  mindra: 'Mindra',
  igym: 'iGym',
  quefalta: 'QueFalta',
  musametrica: 'MusaMetrica',
  questly: 'Questly',
  fck: 'FCK',
  easyout: 'Easyout',
  carmen: 'Carmen',
  mediatools: 'Media Tools',
}

const FLAG_LABELS = {
  queue: 'Cola',
  circuit: 'Circuitos',
  idempotency: 'Idempotencia',
  audit: 'Auditoría',
  anomaly: 'Anomalías',
  readOnly: 'Solo lectura',
  health: 'Salud',
  storeCredentials: 'Credenciales',
}

const loading = ref(false)
const error = ref('')
const house = ref(null)
const refreshedAt = ref(null)
const nowTick = ref(Date.now())

let tickTimer

function stopTick() {
  clearInterval(tickTimer)
}

function startTick() {
  stopTick()
  tickTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 30000)
}

const apps = computed(() => house.value?.apps || [])
const flags = computed(() => house.value?.flags || {})
const circuits = computed(() => house.value?.circuits || [])
const queueCount = computed(() => house.value?.queueCount || 0)

const upCount = computed(() => apps.value.filter((app) => app.ok).length)
const downApps = computed(() => apps.value.filter((app) => !app.ok))
const unlinkedApps = computed(() => apps.value.filter((app) => app.ok && app.linked === false))
const openCircuits = computed(() => circuits.value.filter((c) => c.state && c.state !== 'closed'))

const flagList = computed(() =>
  Object.entries(flags.value).map(([key, on]) => ({
    key,
    label: FLAG_LABELS[key] || key,
    on: Boolean(on),
  })),
)

const lastUpdatedLabel = computed(() => {
  nowTick.value
  if (!refreshedAt.value) return ''
  const mins = Math.max(0, Math.round((Date.now() - refreshedAt.value) / 60000))
  if (mins < 1) return 'Actualizado hace un momento'
  if (mins === 1) return 'Actualizado hace 1 min'
  return `Actualizado hace ${mins} min`
})

function appName(key) {
  return APP_NAMES[key] || key
}

function joinNames(list) {
  const names = list.map((app) => appName(app.app || app))
  if (names.length <= 1) return names[0] || ''
  if (names.length === 2) return `${names[0]} y ${names[1]}`
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
}

function appState(app) {
  if (!app?.ok) return 'down'
  if (app.linked === false) return 'unlinked'
  return 'ok'
}

function stateLabel(app) {
  const state = appState(app)
  if (state === 'unlinked') return 'Sin vincular'
  if (state === 'ok') return 'En línea'
  if (app.status === 'circuit_open') return 'En pausa'
  if (app.status === 'disabled') return 'Desactivada'
  if (app.status === 'unconfigured') return 'Sin configurar'
  if (app.status === 'unreachable') return 'No responde'
  if (String(app.status || '').startsWith('http_')) return 'Responde mal'
  return 'Caída'
}

function stateDetail(app) {
  const state = appState(app)
  if (state === 'ok') return 'Vinculada'
  if (state === 'unlinked') return 'Responde, falta el vínculo'
  if (app.status === 'circuit_open') return 'Varios fallos seguidos'
  if (app.status === 'disabled') return 'Flag apagada'
  if (app.status === 'unconfigured') return 'Sin URL'
  return 'No llega la petición'
}

function circuitLabel(state) {
  if (state === 'open') return 'Abierto'
  if (state === 'half_open') return 'A medias'
  return 'Cerrado'
}

const tone = computed(() => {
  const total = apps.value.length
  const down = downApps.value
  const unlinked = unlinkedApps.value
  const queue = queueCount.value
  if (!total) {
    return { level: 'idle', title: '', detail: '' }
  }
  if (down.length >= 3) {
    return {
      level: 'critical',
      title: 'Varias apps están caídas',
      detail: `${joinNames(down)} no responden. ${upCount.value} de ${total} siguen en pie.`,
    }
  }
  if (down.length || queue > 0) {
    const bits = []
    if (down.length) bits.push(`${joinNames(down)} no responde${down.length === 1 ? '' : 'n'}`)
    if (queue > 0) bits.push(`${queue} pedido${queue === 1 ? '' : 's'} en cola de reintento`)
    return {
      level: 'warning',
      title: down.length ? 'Hay apps que no responden' : 'Hay pedidos esperando reintento',
      detail: `${bits.join('. ')}.`,
    }
  }
  if (unlinked.length) {
    return {
      level: 'alert',
      title: 'Las apps responden',
      detail: `${upCount.value} de ${total} en pie. ${joinNames(unlinked)} contestan, pero no están vinculadas.`,
    }
  }
  return {
    level: 'ok',
    title: 'Casa en pie',
    detail: `${upCount.value} de ${total} responden y están vinculadas. La cola está vacía.`,
  }
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await fetchOpsStatus()
    house.value = data?.house || null
    refreshedAt.value = Date.now()
  } catch (err) {
    error.value = err?.message || 'No pude cargar el estado de la casa.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()
  startTick()
})
onActivated(() => {
  if (house.value) load()
})
onUnmounted(stopTick)
</script>

<template>
  <section
    v-if="embedded || open"
    class="ops-shell house-shell"
    :class="{ embedded }"
    :data-level="tone.level"
    :role="embedded ? 'region' : 'dialog'"
    aria-labelledby="house-title"
  >
    <header class="head">
      <div>
        <h2 id="house-title">Casa</h2>
        <p class="sub">Apps, cola y circuitos de Gara</p>
      </div>
      <div class="head-actions">
        <span v-if="lastUpdatedLabel && !loading" class="updated">{{ lastUpdatedLabel }}</span>
        <button type="button" class="ghost-btn" :disabled="loading" title="Actualizar" @click="load">↻</button>
        <button v-if="!embedded" type="button" class="close" aria-label="Cerrar" @click="emit('close')">✕</button>
      </div>
    </header>

    <p v-if="tone.title" class="tone-banner">
      <strong>{{ tone.title }}</strong>
      <span>{{ tone.detail }}</span>
    </p>

    <p v-if="loading && !apps.length" class="state">Cargando la casa…</p>
    <p v-else-if="error || house?.error" class="error">{{ error || house.error }}</p>

    <template v-else-if="house">
      <div class="kpis">
        <article class="kpi" :data-tone="downApps.length ? 'warn' : 'ok'">
          <span class="k">Responden</span>
          <strong><span class="dot" aria-hidden="true" />{{ upCount }}/{{ apps.length }}</strong>
          <span class="hint">apps que contestan ahora</span>
        </article>
        <article class="kpi" :data-tone="queueCount ? 'warn' : 'ok'">
          <span class="k">Cola</span>
          <strong><span class="dot" aria-hidden="true" />{{ queueCount }}</strong>
          <span class="hint">{{ queueCount ? 'pedidos en reintento' : 'sin pedidos pendientes' }}</span>
        </article>
        <article class="kpi" :data-tone="unlinkedApps.length ? 'warn' : 'ok'">
          <span class="k">Sin vínculo</span>
          <strong>{{ unlinkedApps.length }}</strong>
          <span class="hint">responden, falta la cuenta</span>
        </article>
        <article class="kpi" :data-tone="downApps.length ? 'warn' : 'ok'">
          <span class="k">Caídas</span>
          <strong>{{ downApps.length }}</strong>
          <span class="hint">{{ downApps.length ? joinNames(downApps) : 'ninguna ahora' }}</span>
        </article>
      </div>

      <section class="panel">
        <h3>Apps</h3>
        <ul v-if="apps.length" class="apps">
          <li v-for="app in apps" :key="app.app" :data-state="appState(app)">
            <strong>{{ appName(app.app) }}</strong>
            <span>{{ stateLabel(app) }}</span>
            <p>{{ stateDetail(app) }}</p>
          </li>
        </ul>
        <p v-else class="empty-inline">Sin datos de apps.</p>
      </section>

      <div class="cols">
        <section class="panel">
          <h3>Flags</h3>
          <div v-if="flagList.length" class="flag-row">
            <span v-for="flag in flagList" :key="flag.key" class="chip" :data-on="flag.on ? '1' : '0'">
              {{ flag.label }}
              <strong>{{ flag.on ? 'on' : 'off' }}</strong>
            </span>
          </div>
          <p v-else class="empty-inline">Sin flags en esta lectura.</p>
        </section>

        <section v-if="openCircuits.length" class="panel">
          <h3>Circuitos en pausa</h3>
          <ul class="list">
            <li v-for="c in openCircuits" :key="c.app">
              <strong>{{ appName(c.app) }}</strong>
              <span class="grow">{{ circuitLabel(c.state) }}</span>
              <em>{{ c.failures }} fallos</em>
            </li>
          </ul>
        </section>
        <section v-else-if="circuits.length" class="panel">
          <h3>Circuitos</h3>
          <p class="empty-inline">Todos cerrados. Ninguna app está en pausa por fallos.</p>
        </section>
      </div>
    </template>
  </section>
</template>

<style scoped>
.apps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.65rem;
}

.apps li {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-height: 5.4rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--line);
  border-radius: 0.9rem;
  background: color-mix(in srgb, var(--sea-soft) 42%, var(--surface));
}

.apps li[data-state='unlinked'] {
  border-color: color-mix(in srgb, #c48a2a 48%, var(--line));
}

.apps li[data-state='down'] {
  border-color: color-mix(in srgb, #c4554a 50%, var(--line));
  background: color-mix(in srgb, #c4554a 8%, var(--surface));
}

.apps strong {
  font-size: 1rem;
  font-weight: 800;
}

.apps span {
  font-size: 0.82rem;
  font-weight: 700;
}

.apps li[data-state='ok'] span {
  color: #2d7a4f;
}

.apps li[data-state='unlinked'] span {
  color: #c48a2a;
}

.apps li[data-state='down'] span {
  color: #c4554a;
}

.apps p {
  margin: 0.2rem 0 0;
  color: var(--ink-soft);
  font-size: 0.82rem;
  line-height: 1.35;
}

.flag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.flag-row .chip[data-on='0'] {
  opacity: 0.72;
}

.flag-row .chip[data-on='1'] strong {
  color: var(--sea);
}

.flag-row .chip[data-on='0'] strong {
  color: var(--ink-soft);
}

@media (max-width: 720px) {
  .house-shell .head {
    flex-wrap: wrap;
  }

  .house-shell .head-actions {
    width: 100%;
    justify-content: space-between;
  }

  .house-shell .updated {
    white-space: normal;
  }
}
</style>
